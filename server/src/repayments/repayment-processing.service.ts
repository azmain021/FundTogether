import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHash } from 'node:crypto';
import { Connection, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { AuditAction, CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus, InvestmentStatus, NotificationType, UserRole, WalletAccountType } from '../common/enums';
import { Investment } from '../investments/schemas/investment.schema';
import { NotificationWriter } from '../notifications/notification-writer.service';
import { Wallet } from '../wallets/schemas/wallet.schema';
import { WalletTransferService } from '../wallets/wallet-transfer.service';
import { RepaymentCredit, RepaymentPayment } from './schemas/repayment-payment.schema';
import { RepaymentSchedule } from './schemas/repayment-schedule.schema';

// Repayment
@Injectable()
export class RepaymentProcessingService {
  private readonly logger = new Logger(RepaymentProcessingService.name);
  private readonly batchSize = 20;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    @InjectModel(Wallet.name) private readonly wallets: Model<Wallet>,
    @InjectModel(RepaymentSchedule.name) private readonly schedules: Model<RepaymentSchedule>,
    @InjectModel(RepaymentPayment.name) private readonly payments: Model<RepaymentPayment>,
    @InjectModel(RepaymentCredit.name) private readonly credits: Model<RepaymentCredit>,
    private readonly transfers: WalletTransferService,
    private readonly audit: AuditWriter,
    private readonly notifications: NotificationWriter,
  ) {}

  // Scheduler
  @Cron(CronExpression.EVERY_MINUTE, { name: 'investment-repayments', waitForCompletion: true })
  async reconcile() {
    const now = new Date();
    for await (const campaign of this.campaigns.find({ status: CampaignStatus.Funded,
      financialModel: CampaignFinancialModel.Repayment, settlementStatus: CampaignSettlementStatus.Settled,
      nextRepaymentAt: { $lte: now } }).select('_id').lean().cursor()) {
      try { await this.processCampaign(campaign._id, now); }
      catch (error) { this.logger.error(`Repayment processing failed for ${campaign._id.toHexString()}`, error); }
    }
    await this.deliverNotifications();
  }

  async processCampaign(campaignId: Types.ObjectId, now = new Date()) {
    await Promise.all([this.transfers.prepare(), this.payments.init(), this.credits.init()]);
    // Batches
    // Resume from the saved cursor.
    for (let step = 0; step < 100; step++) {
      const result = await this.connection.transaction(session => this.processBatch(campaignId, now, session));
      if (result !== 'continue') break;
    }
  }

  private async processBatch(campaignId: Types.ObjectId, now: Date, session: ClientSession) {
    const campaign = await this.campaigns.findOne({ _id: campaignId, status: CampaignStatus.Funded,
      financialModel: CampaignFinancialModel.Repayment, settlementStatus: CampaignSettlementStatus.Settled,
      deletedAt: null }).session(session).exec();
    const anchor = campaign?.repaymentSchedule;
    if (!campaign || !anchor) return 'stop';
    const completed = campaign.repaymentPaidInstallments ?? 0;
    const installment = anchor.installments[completed];
    if (!installment || installment.dueDate > now) return 'stop';
    const identity = { campaignId, installmentNumber: installment.installmentNumber };
    let payment = await this.payments.findOne(identity).session(session).exec();
    if (!payment) {
      // Lock the campaign before creating the payment.
      await this.campaigns.updateOne({ _id: campaignId }, { $set: { repaymentPaidInstallments: completed, nextRepaymentAt: installment.dueDate } }, { session });
      [payment] = await this.payments.create([{ ...identity, dueAt: installment.dueDate, amount: installment.totalAmount,
        investmentCount: anchor.investmentCount }], { session });
    }
    if (payment.paidAt || payment.amount !== installment.totalAmount || payment.investmentCount !== anchor.investmentCount) {
      throw new ConflictException('Repayment progress does not match the agreed installment');
    }
    const reference = `repayment:${campaignId.toHexString()}:${installment.installmentNumber}`;
    // Reserve
    if (!payment.fundedAt) {
      const business = await this.wallets.findOne({ businessId: campaign.businessId, accountType: WalletAccountType.Business }).session(session).exec();
      if (!business || business.balance < payment.amount) {
        if (!payment.overdueAt) {
          payment.overdueAt = new Date();
          await payment.save({ session });
          await this.audit.record({ actor: { role: 'system' }, action: AuditAction.RepaymentOverdue, entityType: 'campaign', entityId: campaignId,
            changes: { installmentNumber: { after: payment.installmentNumber } } }, session);
        }
        return 'overdue';
      }
      const [reserve] = await this.wallets.create([{ accountType: WalletAccountType.RepaymentReserve, repaymentPaymentId: payment._id, balance: 0 }], { session });
      if (payment.amount > 0) await this.transfers.transfer({ reference: `${reference}:reserve`, sourceWalletId: business._id,
        destinationWalletId: reserve._id, amount: payment.amount }, session);
      payment.reserveWalletId = reserve._id;
      payment.fundedAt = new Date();
      await this.audit.record({ actor: { role: 'system' }, action: AuditAction.RepaymentReserved, entityType: 'campaign', entityId: campaignId,
        changes: { installmentNumber: { after: payment.installmentNumber } } }, session);
    }
    // Credits
    const rows = await this.schedules.find({ campaignId, ...(payment.lastInvestmentId ? { investmentId: { $gt: payment.lastInvestmentId } } : {}) })
      .sort({ investmentId: 1 }).limit(this.batchSize).session(session).lean().exec();
    for (const schedule of rows) {
      const row = schedule.installments[completed];
      if (!row || row.installmentNumber !== installment.installmentNumber || !payment.reserveWalletId) throw new ConflictException('Invalid repayment schedule');
      const wallet = await this.wallets.findOne({ userId: schedule.investorId, accountType: WalletAccountType.Investor }).session(session).exec();
      if (!wallet) throw new ConflictException('Investor account is missing');
      const paidAt = new Date();
      const transfer = row.totalAmount > 0 ? await this.transfers.transfer({ reference: `${reference}:investment:${schedule.investmentId.toHexString()}`,
        sourceWalletId: payment.reserveWalletId, destinationWalletId: wallet._id, amount: row.totalAmount, investmentId: schedule.investmentId }, session) : undefined;
      await this.credits.create([{ paymentId: payment._id, investmentId: schedule.investmentId, installmentNumber: installment.installmentNumber,
        amount: row.totalAmount, transferId: transfer?._id, paidAt }], { session });
      if (completed + 1 === anchor.installments.length) {
        const updated = await this.investments.updateOne({ _id: schedule.investmentId, status: InvestmentStatus.Confirmed },
          { $set: { status: InvestmentStatus.FullyRepaid, repaidAt: paidAt } }, { session });
        if (updated.modifiedCount !== 1) throw new ConflictException('Investment is not eligible for final repayment');
      }
      payment.postedCount++;
      payment.postedAmount += row.totalAmount;
      payment.lastInvestmentId = schedule.investmentId;
    }
    if (payment.postedCount > payment.investmentCount || payment.postedAmount > payment.amount ||
      (!rows.length && payment.postedCount !== payment.investmentCount)) throw new ConflictException('Installment credits do not reconcile');
    // Completion
    if (payment.postedCount === payment.investmentCount) {
      if (payment.postedAmount !== payment.amount) throw new ConflictException('Installment credits do not balance');
      const reserve = await this.wallets.findById(payment.reserveWalletId).session(session).exec();
      if (reserve?.balance !== 0) throw new ConflictException('Repayment reserve is not empty');
      payment.paidAt = new Date();
      const next = anchor.installments[completed + 1];
      await this.campaigns.updateOne({ _id: campaignId }, {
        $set: { repaymentPaidInstallments: completed + 1, ...(next ? { nextRepaymentAt: next.dueDate } : { repaymentsCompletedAt: payment.paidAt }) },
        ...(next ? {} : { $unset: { nextRepaymentAt: 1 } }),
      }, { session });
      await this.audit.record({ actor: { role: 'system' }, action: AuditAction.RepaymentPaid, entityType: 'campaign', entityId: campaignId,
        changes: { installmentNumber: { after: payment.installmentNumber } } }, session);
    }
    await payment.save({ session });
    return 'continue';
  }

  // Retry
  async retry(id: Types.ObjectId, actor: { id: Types.ObjectId; role: UserRole }) {
    if (actor.role !== UserRole.Admin) throw new ForbiddenException();
    const payment = await this.payments.findById(id).exec();
    if (!payment) throw new NotFoundException('Repayment installment not found');
    if (!payment.paidAt) {
      await this.audit.record({ actor, action: AuditAction.RepaymentRetried, entityType: 'campaign', entityId: payment.campaignId,
        changes: { installmentNumber: { after: payment.installmentNumber } } });
      await this.processCampaign(payment.campaignId);
    }
    await this.deliverNotifications();
    return this.payments.findById(id).lean().exec();
  }

  // Default
  async classifyDefault(id: Types.ObjectId, actor: { id: Types.ObjectId; role: UserRole }, reason: string) {
    if (actor.role !== UserRole.Admin) throw new ForbiddenException();
    if (typeof reason !== 'string' || !reason.trim() || reason.length > 1000) throw new ConflictException('A default reason is required');
    return this.connection.transaction(async session => {
      const payment = await this.payments.findById(id).session(session).exec();
      if (!payment) throw new NotFoundException('Repayment installment not found');
      if (!payment.overdueAt || payment.fundedAt) throw new ConflictException('Only outstanding overdue installments may be classified as defaulted');
      if (payment.defaultedAt) return payment;
      payment.defaultedAt = new Date();
      payment.defaultedBy = actor.id;
      payment.defaultReason = reason.trim();
      await payment.save({ session });
      await this.audit.record({ actor, action: AuditAction.RepaymentDefaulted, entityType: 'campaign', entityId: payment.campaignId,
        changes: { installmentNumber: { after: payment.installmentNumber } } }, session);
      return payment;
    });
  }

  // Notifications
  async deliverNotifications() {
    for (const event of ['overdue', 'paid'] as const) {
      const occurred = event === 'paid' ? 'paidAt' : 'overdueAt';
      const notified = event === 'paid' ? 'paidNotifiedAt' : 'overdueNotifiedAt';
      const cursor = event === 'paid' ? 'paidNotificationCursor' : 'overdueNotificationCursor';
      for await (const payment of this.payments.find({ [occurred]: { $exists: true }, [notified]: { $exists: false } }).lean().cursor()) {
        try {
          const campaign = await this.campaigns.findById(payment.campaignId).lean().exec();
          if (!campaign) continue;
          const notify = (recipientId: Types.ObjectId, owner = false) => this.notifications.notify({
            recipientIds: [recipientId], type: event === 'paid' ? NotificationType.RepaymentPaid : NotificationType.RepaymentOverdue,
            title: event === 'paid' ? 'Repayment completed' : 'Repayment overdue',
            message: `${campaign.title}: installment ${payment.installmentNumber} ${event === 'paid' ? 'has been credited to investor accounts.' : 'could not be covered by the business account and will be retried.'}`,
            link: owner ? `/business/campaigns/${campaign._id.toHexString()}` : '/investor/history', entityType: 'campaign', entityId: campaign._id,
          }, new Types.ObjectId(createHash('sha256').update(`${payment._id.toHexString()}:${event}:${recipientId.toHexString()}`).digest('hex').slice(0, 24)));
          if (campaign.ownerId) await notify(campaign.ownerId, true);
          const rows = await this.schedules.find({ campaignId: campaign._id, ...(payment[cursor] ? { investmentId: { $gt: payment[cursor] } } : {}) })
            .sort({ investmentId: 1 }).limit(200).lean().exec();
          for (const row of rows) await notify(row.investorId);
          await this.payments.updateOne({ _id: payment._id, [cursor]: payment[cursor] ?? { $exists: false } }, {
            $set: rows.length ? { [cursor]: rows[rows.length - 1].investmentId } : { [notified]: new Date() },
          }).exec();
        } catch (error) { this.logger.error(`Repayment notification delivery failed for ${payment._id.toHexString()}`, error); }
      }
    }
  }
}
