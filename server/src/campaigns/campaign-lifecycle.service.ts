import { ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Connection, Model, Types } from 'mongoose';
import type { QueryFilter } from 'mongoose';
import type { ClientSession } from 'mongoose';
import type { AuditService } from '../audit/audit-service.contract';
import { AuditWriter } from '../audit/audit-writer.service';
import { AuditAction, CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus, UserRole } from '../common/enums';
import { AuditEvent } from '../audit/schemas/audit-event.schema';
import { CampaignLifecycleNotification } from './schemas/campaign-lifecycle-notification.schema';
import type { CampaignOutcome } from './schemas/campaign-lifecycle-notification.schema';
import { Campaign } from './schemas/campaign.schema';
import { campaignStatusAt } from './campaign-status';
import { CampaignSettlementService } from './campaign-settlement.service';
import { approvedRepaymentFilter } from './repayment-campaign-gate';
import { validRepaymentAgreement } from '../repayments/repayment-calculator';

const allowedFrom: Record<CampaignOutcome, CampaignStatus[]> = {
  [CampaignStatus.Funded]: [CampaignStatus.Active],
  [CampaignStatus.Expired]: [CampaignStatus.Active],
  [CampaignStatus.Cancelled]: [CampaignStatus.Active],
  [CampaignStatus.Closed]: [CampaignStatus.Funded, CampaignStatus.Expired, CampaignStatus.Cancelled],
};

@Injectable()
export class CampaignLifecycleService {
  private readonly logger = new Logger(CampaignLifecycleService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(AuditEvent.name) private readonly events: Model<AuditEvent>,
    @InjectModel(CampaignLifecycleNotification.name) private readonly notifications: Model<CampaignLifecycleNotification>,
    private readonly audit: AuditWriter,
    private readonly settlement: CampaignSettlementService,
  ) {}

  async reserveUnits(id: Types.ObjectId, units: number, now: Date, session: ClientSession) {
    const active = { _id: id, status: CampaignStatus.Active, endsAt: { $gt: now }, deletedAt: null,
      $or: [{ financialModel: { $ne: CampaignFinancialModel.Repayment } }, approvedRepaymentFilter],
    };
    const campaign = await this.campaigns.findOneAndUpdate(
      { ...active, remainingUnits: { $gte: units } },
      { $inc: { remainingUnits: -units } },
      { returnDocument: 'after', session },
    ).exec();
    if (campaign) {
      if (campaign.financialModel === CampaignFinancialModel.Repayment && !validRepaymentAgreement(campaign.repaymentAgreement)) {
        throw new ConflictException({ code: 'REPAYMENT_AGREEMENT_NOT_READY', message: 'A valid approved repayment agreement is required.' });
      }
      return campaign;
    }

    const current = await this.campaigns.findOne({ _id: id, deletedAt: null }).session(session).exec();
    if (current?.financialModel === CampaignFinancialModel.Repayment && (!current.repaymentAgreementApprovedAt || !validRepaymentAgreement(current.repaymentAgreement))) {
      throw new ConflictException({ code: 'REPAYMENT_AGREEMENT_NOT_READY', message: 'Repayment campaigns are awaiting agreement and schedule availability.' });
    }
    if (current && (campaignStatusAt(current, now) === CampaignStatus.Funded ||
        (current.status === CampaignStatus.Active && current.endsAt && current.endsAt > now))) {
      throw new ConflictException({ code: 'UNITS_UNAVAILABLE', message: 'The requested units are no longer available.' });
    }
    throw new ConflictException({ code: 'CAMPAIGN_NOT_ACTIVE', message: 'This campaign is no longer accepting investments.' });
  }

  async markFundedIfSoldOut(id: Types.ObjectId, session: ClientSession) {
    return this.transition(id, CampaignStatus.Funded, { role: 'system' }, session);
  }

  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'campaign-expiry', waitForCompletion: true })
  async reconcile() {
    await this.settlement.prepare();
    const now = new Date();
    const candidates = this.campaigns.find({
      status: CampaignStatus.Active, deletedAt: null,
      $or: [{ endsAt: { $lte: now }, remainingUnits: { $gt: 0 } }, { remainingUnits: 0 }],
    }).select('status endsAt remainingUnits').lean().cursor();

    for await (const campaign of candidates) {
      const status = campaign.remainingUnits === 0 ? CampaignStatus.Funded : campaignStatusAt(campaign, now);
      if (status !== CampaignStatus.Expired && status !== CampaignStatus.Funded) continue;
      try {
        await this.connection.transaction(session => this.transition(campaign._id, status, { role: 'system' }, session, now));
      } catch (error) {
        this.logger.error(`Could not reconcile campaign ${campaign._id.toHexString()}`, error);
      }
    }
    const pending = this.campaigns.find({ financialModel: CampaignFinancialModel.Repayment,
      settlementStatus: CampaignSettlementStatus.RefundPending }).select('_id').lean().cursor();
    for await (const campaign of pending) await this.settlement.processRefunds(campaign._id);
  }

  async cancel(id: Types.ObjectId, actor: Parameters<AuditService['record']>[0]['actor'], reason: string) {
    if (actor.role !== UserRole.Admin) throw new ForbiddenException('Administrator authorization is required');
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 1000) throw new ConflictException('A cancellation reason is required');
    reason = reason.trim();
    const campaign = await this.connection.transaction(async session => {
      const current = await this.campaigns.findOne({ _id: id, deletedAt: null }).session(session).exec();
      if (current?.status === CampaignStatus.Cancelled && current.cancellationReason === reason) return current;
      const cancelled = await this.transition(id, CampaignStatus.Cancelled, actor, session, new Date(), reason);
      if (!cancelled) throw new ConflictException('Only an active, underfunded repayment campaign can be cancelled');
      return cancelled;
    });
    await this.settlement.processRefunds(campaign._id);
    return this.campaigns.findById(campaign._id).exec();
  }

  async close(id: Types.ObjectId, actor: Parameters<AuditService['record']>[0]['actor']) {
    return this.connection.transaction(async session => {
      const campaign = await this.campaigns.findOne({ _id: id, deletedAt: null }).session(session).exec();
      if (campaign?.status === CampaignStatus.Closed) return campaign;
      if (campaign?.financialModel === CampaignFinancialModel.Repayment && campaign.settlementStatus !== CampaignSettlementStatus.Refunded &&
        !(campaign.settlementStatus === CampaignSettlementStatus.Settled && campaign.repaymentsCompletedAt &&
          campaign.repaymentPaidInstallments === campaign.repaymentSchedule?.installments.length)) {
        throw new ConflictException('Repayment campaigns can close only after all financial obligations have been completed');
      }
      const now = new Date();
      if (campaign?.status === CampaignStatus.Active) {
        const status = campaignStatusAt(campaign, now);
        if (status === CampaignStatus.Expired || status === CampaignStatus.Funded) {
          await this.transition(id, status, { role: 'system' }, session, now);
        }
      }
      const closed = await this.transition(id, CampaignStatus.Closed, actor, session, now);
      if (!closed) throw new ConflictException('Only funded or expired campaigns can be closed.');
      return closed;
    });
  }

  async timeline(id: Types.ObjectId) {
    const events = await this.events.find({
      entityType: 'campaign', entityId: id,
      action: { $in: [AuditAction.CampaignApproved, AuditAction.CampaignStatusChanged] },
    }).select('createdAt changes.status actorRole').sort({ createdAt: 1, _id: 1 }).lean().exec();

    return events.flatMap(event => {
      const status = event.changes?.status;
      if (!status) return [];
      return [{ id: event._id, from: status.before, to: status.after, at: event.createdAt, actorRole: event.actorRole }];
    });
  }

  private async transition(
    id: Types.ObjectId, to: CampaignOutcome, actor: Parameters<AuditService['record']>[0]['actor'],
    session: ClientSession, now = new Date(), reason?: string,
  ) {
    const conditions: QueryFilter<Campaign> = { _id: id, deletedAt: null, status: { $in: allowedFrom[to] } };
    if (to === CampaignStatus.Funded) conditions.remainingUnits = 0;
    if (to === CampaignStatus.Expired) {
      conditions.endsAt = { $lte: now };
      conditions.remainingUnits = { $gt: 0 };
    }
    if (to === CampaignStatus.Cancelled) {
      conditions.financialModel = CampaignFinancialModel.Repayment;
      conditions.settlementStatus = CampaignSettlementStatus.Escrow;
      conditions.remainingUnits = { $gt: 0 };
      conditions.endsAt = { $gt: now };
    }
    const previous = await this.campaigns.findOneAndUpdate(conditions, { $set: { status: to, ...(reason ? { cancellationReason: reason } : {}) } }, { session, returnDocument: 'before' }).exec();
    if (!previous) return null;

    if (previous.financialModel === CampaignFinancialModel.Repayment) {
      if (to === CampaignStatus.Funded) await this.settlement.settle(previous, session, now);
      if (to === CampaignStatus.Expired || to === CampaignStatus.Cancelled) {
        if (previous.settlementStatus !== CampaignSettlementStatus.Escrow) throw new ConflictException('Campaign is not eligible for refunds');
        await this.campaigns.updateOne({ _id: id }, { $set: { settlementStatus: CampaignSettlementStatus.RefundPending, refundedAmount: 0 } }, { session }).exec();
      }
    }

    await this.audit.record({
      actor, action: AuditAction.CampaignStatusChanged, entityType: 'campaign', entityId: id,
      changes: { status: { before: previous.status, after: to } },
    }, session);
    await this.notifications.create([{ campaignId: id, status: to }], { session });
    return this.campaigns.findById(id).session(session).exec();
  }
}
