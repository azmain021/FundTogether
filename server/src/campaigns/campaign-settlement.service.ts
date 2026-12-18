import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { Business } from '../businesses/schemas/business.schema';
import { AuditAction, CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus, InvestmentStatus, NotificationType } from '../common/enums';
import { Investment } from '../investments/schemas/investment.schema';
import { NotificationDelivery } from '../notifications/notification-delivery.service';
import { WalletAccountsService } from '../wallets/wallet-accounts.service';
import { WalletTransferService } from '../wallets/wallet-transfer.service';
import { WalletsService } from '../wallets/wallets.service';
import { WalletTransfer } from '../wallets/schemas/transfer.schema';
import { Campaign } from './schemas/campaign.schema';
import { RepaymentScheduleService } from '../repayments/repayment-schedule.service';

@Injectable()
export class CampaignSettlementService {
  private readonly logger = new Logger(CampaignSettlementService.name);
  private readonly refundBatchSize = 100;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(WalletTransfer.name) private readonly transferRecords: Model<WalletTransfer>,
    private readonly accounts: WalletAccountsService,
    private readonly wallets: WalletsService,
    private readonly transfers: WalletTransferService,
    private readonly audit: AuditWriter,
    private readonly notifications: NotificationDelivery,
    private readonly schedules: RepaymentScheduleService,
  ) {}

  async prepare() {
    await Promise.all([this.transfers.prepare(), this.schedules.prepare()]);
  }

  async settle(campaign: Campaign & { _id: Types.ObjectId }, session: ClientSession, now: Date) {
    if (campaign.financialModel !== CampaignFinancialModel.Repayment) return;
    if (campaign.settlementStatus !== CampaignSettlementStatus.Escrow || campaign.remainingUnits !== 0) {
      throw new ConflictException('Campaign is not ready for settlement');
    }
    const escrow = await this.accounts.ensureEscrowWallet(campaign._id, session);
    if (escrow.balance !== campaign.fundingTarget) throw new ConflictException('Campaign escrow does not match its funding target');
    const repaymentSchedule = await this.schedules.activateCampaign(campaign, now, session);
    const businessWallet = await this.accounts.ensureBusinessWallet(campaign.businessId, session);
    const transfer = await this.transfers.transfer({
      reference: `campaign:${campaign._id.toHexString()}:settlement`, sourceWalletId: escrow._id,
      destinationWalletId: businessWallet._id, amount: campaign.fundingTarget,
    }, session);
    await this.campaigns.updateOne({ _id: campaign._id }, { $set: {
      settlementStatus: CampaignSettlementStatus.Settled, settledAmount: campaign.fundingTarget,
       settledAt: now, settlementTransferId: transfer._id, repaymentSchedule,
       repaymentPaidInstallments: 0, nextRepaymentAt: repaymentSchedule.installments[0].dueDate,
    } }, { session }).exec();
    await this.audit.record({ actor: { role: 'system' }, action: AuditAction.CampaignSettled, entityType: 'campaign', entityId: campaign._id }, session);
  }

  // Each refund and its progress marker commit together. Reconciliation can resume
  // from the remaining confirmed investments after any interruption.
  async processRefunds(campaignId: Types.ObjectId) {
    try {
      await this.transfers.prepare();
      for (let index = 0; index < this.refundBatchSize; index++) {
        const result = await this.connection.transaction(session => this.refundNext(campaignId, session));
        await this.notifications.deliver(result.notificationIds);
        if (result.done) return;
      }
    } catch (error) {
      this.logger.error(`Refund processing pending for ${campaignId.toHexString()}`, error);
    }
  }

  private async refundNext(campaignId: Types.ObjectId, session: ClientSession) {
    const campaign = await this.campaigns.findOne({ _id: campaignId, financialModel: CampaignFinancialModel.Repayment,
      settlementStatus: CampaignSettlementStatus.RefundPending, status: { $in: [CampaignStatus.Expired, CampaignStatus.Cancelled] },
    }).session(session).exec();
    if (!campaign) return { done: true, notificationIds: [] };
    const escrow = await this.accounts.ensureEscrowWallet(campaignId, session);
    const investment = await this.investments.findOne({ campaignId, status: InvestmentStatus.Confirmed }).sort({ _id: 1 }).session(session).exec();
    if (!investment) {
      const expected = (campaign.totalUnits - campaign.remainingUnits) * campaign.unitPrice;
      if (escrow.balance !== 0 || (campaign.refundedAmount ?? 0) !== expected) {
        throw new ConflictException('Campaign refund balance does not reconcile');
      }
      await this.campaigns.updateOne({ _id: campaignId, settlementStatus: CampaignSettlementStatus.RefundPending }, { $set: {
        settlementStatus: CampaignSettlementStatus.Refunded, refundCompletedAt: new Date(),
      } }, { session }).exec();
      await this.audit.record({ actor: { role: 'system' }, action: AuditAction.CampaignRefunded, entityType: 'campaign', entityId: campaignId }, session);
      const ownerId = campaign.ownerId ?? (await this.businesses.findById(campaign.businessId).select('ownerId').session(session).exec())?.ownerId;
      const notificationIds = ownerId ? await this.notifications.enqueue({ recipientIds: [ownerId], type: NotificationType.CampaignRefunded,
        title: 'Campaign refunds completed', message: `All virtual refunds for ${campaign.title} have been processed.`,
        link: `/business/campaigns/${campaignId.toHexString()}`, entityType: 'campaign', entityId: campaignId }, session) : [];
      return { done: true, notificationIds };
    }
    if (investment.financialModel !== CampaignFinancialModel.Repayment || !investment.purchaseTransferId ||
      !Number.isSafeInteger(investment.totalCost) || investment.totalCost <= 0 || investment.totalCost !== investment.units * investment.unitPriceAtPurchase) {
      throw new ConflictException('Investment is missing valid escrow purchase records');
    }
    const investorWallet = await this.wallets.getWallet(investment.investorId, session);
    if (!investorWallet) throw new ConflictException('Investor virtual wallet is unavailable');
    if (!await this.transferRecords.exists({ _id: investment.purchaseTransferId, investmentId: investment._id,
      sourceWalletId: investorWallet._id, destinationWalletId: escrow._id, amount: investment.totalCost }).session(session)) {
      throw new ConflictException('Investment escrow transfer could not be verified');
    }
    const transfer = await this.transfers.transfer({ reference: `investment:${investment._id.toHexString()}:refund`,
      sourceWalletId: escrow._id, destinationWalletId: investorWallet._id, amount: investment.totalCost, investmentId: investment._id,
    }, session);
    await this.investments.updateOne({ _id: investment._id, status: InvestmentStatus.Confirmed }, { $set: {
      status: InvestmentStatus.Refunded, refundTransferId: transfer._id, refundedAt: new Date(),
    } }, { session }).exec();
    await this.campaigns.updateOne({ _id: campaignId, settlementStatus: CampaignSettlementStatus.RefundPending },
      { $inc: { refundedAmount: investment.totalCost } }, { session }).exec();
    await this.audit.record({ actor: { role: 'system' }, action: AuditAction.InvestmentRefunded, entityType: 'investment', entityId: investment._id }, session);
    const notificationIds = await this.notifications.enqueue({ recipientIds: [investment.investorId], type: NotificationType.InvestmentRefunded,
      title: 'Virtual investment refunded', message: `Your original virtual investment in ${campaign.title} was returned to your wallet.`,
      link: `/investor/receipts/${investment._id.toHexString()}`, entityType: 'investment', entityId: investment._id }, session);
    return { done: false, notificationIds };
  }
}
