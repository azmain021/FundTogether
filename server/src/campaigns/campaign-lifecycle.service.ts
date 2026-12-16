import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Connection, Model, Types } from 'mongoose';
import type { QueryFilter } from 'mongoose';
import type { ClientSession } from 'mongoose';
import type { AuditService } from '../audit/audit-service.contract';
import { AuditWriter } from '../audit/audit-writer.service';
import { AuditAction, CampaignStatus } from '../common/enums';
import { AuditEvent } from '../audit/schemas/audit-event.schema';
import { CampaignLifecycleNotification } from './schemas/campaign-lifecycle-notification.schema';
import type { CampaignOutcome } from './schemas/campaign-lifecycle-notification.schema';
import { Campaign } from './schemas/campaign.schema';
import { campaignStatusAt } from './campaign-status';

const allowedFrom: Record<CampaignOutcome, CampaignStatus[]> = {
  [CampaignStatus.Funded]: [CampaignStatus.Active],
  [CampaignStatus.Expired]: [CampaignStatus.Active],
  [CampaignStatus.Closed]: [CampaignStatus.Funded, CampaignStatus.Expired],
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
  ) {}

  async reserveUnits(id: Types.ObjectId, units: number, now: Date, session: ClientSession) {
    const active = { _id: id, status: CampaignStatus.Active, endsAt: { $gt: now }, deletedAt: null };
    const campaign = await this.campaigns.findOneAndUpdate(
      { ...active, remainingUnits: { $gte: units } },
      { $inc: { remainingUnits: -units } },
      { returnDocument: 'after', session },
    ).exec();
    if (campaign) return campaign;

    const current = await this.campaigns.findOne({ _id: id, deletedAt: null }).session(session).exec();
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
    const now = new Date();
    const candidates = this.campaigns.find({
      status: CampaignStatus.Active, deletedAt: null,
      $or: [{ endsAt: { $lte: now }, remainingUnits: { $gt: 0 } }, { remainingUnits: 0 }],
    }).select('status endsAt remainingUnits').lean().cursor();

    for await (const campaign of candidates) {
      const status = campaignStatusAt(campaign, now);
      if (status !== CampaignStatus.Expired && status !== CampaignStatus.Funded) continue;
      try {
        await this.connection.transaction(session => this.transition(campaign._id, status, { role: 'system' }, session, now));
      } catch (error) {
        this.logger.error(`Could not reconcile campaign ${campaign._id.toHexString()}`, error);
      }
    }
  }

  async close(id: Types.ObjectId, actor: Parameters<AuditService['record']>[0]['actor']) {
    return this.connection.transaction(async session => {
      const campaign = await this.campaigns.findOne({ _id: id, deletedAt: null }).session(session).exec();
      if (campaign?.status === CampaignStatus.Closed) return campaign;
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
    session: ClientSession, now = new Date(),
  ) {
    const conditions: QueryFilter<Campaign> = { _id: id, deletedAt: null, status: { $in: allowedFrom[to] } };
    if (to === CampaignStatus.Funded) conditions.remainingUnits = 0;
    if (to === CampaignStatus.Expired) {
      conditions.endsAt = { $lte: now };
      conditions.remainingUnits = { $gt: 0 };
    }
    const previous = await this.campaigns.findOneAndUpdate(conditions, { $set: { status: to } }, { session, returnDocument: 'before' }).exec();
    if (!previous) return null;

    await this.audit.record({
      actor, action: AuditAction.CampaignStatusChanged, entityType: 'campaign', entityId: id,
      changes: { status: { before: previous.status, after: to } },
    }, session);
    await this.notifications.create([{ campaignId: id, status: to }], { session });
    return this.campaigns.findById(id).session(session).exec();
  }
}
