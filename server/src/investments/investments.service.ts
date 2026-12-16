import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, mongo, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { Business } from '../businesses/schemas/business.schema';
import { CampaignLifecycleDelivery } from '../campaigns/campaign-lifecycle-delivery.service';
import { CampaignLifecycleService } from '../campaigns/campaign-lifecycle.service';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { AuditAction, InvestmentStatus, TransactionType, UserRole } from '../common/enums';
import { campaignStatusAt } from '../campaigns/campaign-status';
import { Transaction } from '../wallets/schemas/transaction.schema';
import { WalletsService } from '../wallets/wallets.service';
import type { CreateInvestmentDto } from './dto/create-investment.dto';
import type { ListInvestmentsDto } from './dto/list-investments.dto';
import { InvestmentDelivery } from './investment-delivery.service';
import { Investment } from './schemas/investment.schema';

@Injectable()
export class InvestmentsService {
  private readonly historyPageSize = 20;
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    @InjectModel(Transaction.name) private readonly transactions: Model<Transaction>,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    private readonly lifecycle: CampaignLifecycleService,
    private readonly wallets: WalletsService,
    private readonly audit: AuditWriter,
    private readonly delivery: InvestmentDelivery,
    private readonly lifecycleDelivery: CampaignLifecycleDelivery,
  ) {}

  async listMine(investorId: Types.ObjectId, query: ListInvestmentsDto) {
    const filter = this.investmentHistoryFilter(investorId, query);
    const page = query.page ?? 1;
    const [result] = await this.investments.aggregate<{ metadata: Array<{ total: number }>; items: unknown[] }>([
      { $match: filter },
      { $facet: {
        metadata: [{ $count: 'total' }],
        items: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: (page - 1) * this.historyPageSize },
          { $limit: this.historyPageSize },
          { $lookup: { from: 'campaigns', localField: 'campaignId', foreignField: '_id', as: 'campaign' } },
          { $unwind: { path: '$campaign', preserveNullAndEmptyArrays: true } },
          { $project: {
            _id: 1, receiptNumber: 1, units: 1, unitPriceAtPurchase: 1,
            totalCost: 1, createdAt: 1, status: 1,
            campaign: { _id: '$campaign._id', title: '$campaign.title' },
          } },
        ],
      } },
    ]).exec();
    const total = result?.metadata?.[0]?.total ?? 0;
    return { items: result?.items ?? [], page, pageSize: this.historyPageSize, total, hasNext: page * this.historyPageSize < total };
  }

  async getReceipt(investorId: Types.ObjectId, investmentId: Types.ObjectId) {
    const investment = await this.investments.findOne({
      _id: investmentId, investorId, status: InvestmentStatus.Confirmed,
    }).select('_id campaignId units unitPriceAtPurchase totalCost receiptNumber createdAt').lean().exec();
    if (!investment) throw new NotFoundException('Investment receipt not found');
    const [campaign, transaction] = await Promise.all([
      this.campaigns.findById(investment.campaignId).select('title').lean().exec(),
      this.transactions.findOne({
        investmentId: investment._id, userId: investorId, type: TransactionType.InvestmentDebit,
      }).select('balanceAfter').lean().exec(),
    ]);
    if (!transaction) throw new NotFoundException('Investment receipt not found');
    return {
      ...investment,
      campaign: { _id: investment.campaignId, title: campaign?.title ?? 'Campaign no longer available' },
      balanceAfter: transaction.balanceAfter,
      simulated: true,
    };
  }

  statementCursor(investorId: Types.ObjectId, query: ListInvestmentsDto) {
    return this.investments.find(this.investmentHistoryFilter(investorId, query))
      .select('receiptNumber campaignId units unitPriceAtPurchase totalCost createdAt status')
      .populate({ path: 'campaignId', select: 'title' })
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .cursor();
  }

  private investmentHistoryFilter(investorId: Types.ObjectId, query: ListInvestmentsDto) {
    const filter: Record<string, unknown> = { investorId, status: InvestmentStatus.Confirmed };
    if (query.campaignId) filter.campaignId = new Types.ObjectId(query.campaignId);
    if (query.from || query.to) {
      const createdAt: Record<string, Date> = {};
      if (query.from) createdAt.$gte = this.dateBound(query.from, false);
      if (query.to) createdAt.$lte = this.dateBound(query.to, true);
      if (query.from && query.to && createdAt.$gte > createdAt.$lte) {
        throw new BadRequestException('from must be earlier than or equal to to');
      }
      filter.createdAt = createdAt;
    }
    return filter;
  }

  private dateBound(value: string, endOfDay: boolean) {
    const date = new Date(value);
    if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) date.setUTCHours(23, 59, 59, 999);
    return date;
  }

  async getPortfolio(investorId: Types.ObjectId) {
    const [wallet, records] = await Promise.all([
      this.wallets.getOrCreateWallet(investorId),
      this.investments.aggregate<Record<string, any>>([
        { $match: { investorId, status: InvestmentStatus.Confirmed } },
        { $group: {
          _id: '$campaignId',
          units: { $sum: '$units' },
          totalCost: { $sum: '$totalCost' },
          firstPurchase: { $min: '$createdAt' },
          lastPurchase: { $max: '$createdAt' },
        } },
        { $lookup: { from: 'campaigns', localField: '_id', foreignField: '_id', as: 'campaign' } },
        { $unwind: '$campaign' },
        { $lookup: {
          from: 'businesses',
          localField: 'campaign.businessId',
          foreignField: '_id',
          pipeline: [{ $project: { officialName: 1, sector: 1 } }],
          as: 'business',
        } },
        { $unwind: { path: '$business', preserveNullAndEmptyArrays: true } },
        { $project: {
          campaignId: '$campaign._id',
          title: '$campaign.title',
          status: '$campaign.status',
          endsAt: '$campaign.endsAt',
          totalUnits: '$campaign.totalUnits',
          remainingUnits: '$campaign.remainingUnits',
          units: 1,
          totalCost: 1,
          firstPurchase: 1,
          lastPurchase: 1,
          sector: { $ifNull: ['$business.sector', 'other'] },
        } },
        { $sort: { lastPurchase: -1, campaignId: 1 } },
      ]).exec(),
    ]);

    const now = new Date();
    const holdings = records.map(record => {
      const percentFunded = record.totalUnits > 0
        ? Math.round(((record.totalUnits - record.remainingUnits) / record.totalUnits) * 100)
        : 0;
      return {
        campaignId: record.campaignId,
        title: record.title,
        sector: record.sector,
        units: record.units,
        totalCost: record.totalCost,
        averageUnitPrice: record.units > 0 ? record.totalCost / record.units : 0,
        firstPurchase: record.firstPurchase,
        lastPurchase: record.lastPurchase,
        status: campaignStatusAt(
          record as Pick<Campaign, 'remainingUnits' | 'endsAt' | 'status'>,
          now,
        ),
        percentFunded,
      };
    });

    const totalInvested = holdings.reduce((sum, holding) => sum + holding.totalCost, 0);
    const totalUnits = holdings.reduce((sum, holding) => sum + holding.units, 0);
    const sectors = new Map<string, number>();
    for (const holding of holdings) {
      sectors.set(holding.sector, (sectors.get(holding.sector) ?? 0) + holding.totalCost);
    }

    return {
      summary: {
        totalInvested,
        campaignCount: holdings.length,
        totalUnits,
        walletBalance: wallet.balance,
      },
      holdings,
      bySector: [...sectors.entries()]
        .map(([sector, amount]) => ({
          sector,
          amount,
          percent: totalInvested > 0 ? Math.round((amount / totalInvested) * 100) : 0,
        }))
        .sort((a, b) => b.amount - a.amount),
    };
  }

  async purchase(investorId: Types.ObjectId, dto: CreateInvestmentDto) {
    await Promise.all([this.investments.init(), this.wallets.prepareWalletWrites()]);
    const campaignId = new Types.ObjectId(dto.campaignId);
    const investmentId = new Types.ObjectId();
    const ownerNotificationId = new Types.ObjectId();
    const identity = { investorId, idempotencyKey: dto.idempotencyKey };

    const transact = () => this.connection.transaction(async session => {
      const existing = await this.investments.findOne(identity).session(session).exec();
      if (existing) return this.replay(existing, campaignId, dto.units, session);

      const now = new Date();
      const campaign = await this.lifecycle.reserveUnits(campaignId, dto.units, now, session);
      const totalCost = dto.units * campaign.unitPrice;
      if (!Number.isSafeInteger(totalCost) || totalCost <= 0) {
        throw new ConflictException({ code: 'INVALID_CAMPAIGN_PRICE', message: 'This campaign has an invalid unit price.' });
      }
      const ownerId = campaign.ownerId ?? (await this.businesses.findById(campaign.businessId)
        .select('ownerId').session(session).exec())?.ownerId;
      if (!ownerId) {
        throw new ConflictException({ code: 'CAMPAIGN_NOT_ACTIVE', message: 'This campaign is unavailable for investment.' });
      }

      await this.wallets.ensureWallet(investorId, session);
      const wallet = await this.wallets.debit(investorId, totalCost, investmentId, session);
      const [investment] = await this.investments.create([{
        ...identity, _id: investmentId, campaignId, units: dto.units,
        unitPriceAtPurchase: campaign.unitPrice, totalCost,
        receiptNumber: `FT-${now.getUTCFullYear()}-${investmentId.toHexString().toUpperCase()}`,
        campaignRemainingUnitsAfter: campaign.remainingUnits,
        pendingNotifications: { ownerId, campaignTitle: campaign.title, ownerNotificationId },
      }], { session });

      if (!campaign.firstInvestmentAt) {
        await this.campaigns.updateOne(
          { _id: campaignId, firstInvestmentAt: null },
          { $set: { firstInvestmentAt: now } },
          { session },
        ).exec();
      }
      const funded = campaign.remainingUnits === 0 && !!await this.lifecycle.markFundedIfSoldOut(campaignId, session);
      await this.audit.record({
        actor: { role: UserRole.Investor, id: investorId },
        action: AuditAction.InvestmentCreated,
        entityType: 'investment',
        entityId: investmentId,
      }, session);
      return { replayed: false, receipt: this.receipt(investment, wallet.balance, campaign.remainingUnits), funded };
    });

    let result;
    try {
      try {
        result = await transact();
      } catch (error) {
        // A wallet read or purchase for another campaign can initialize this wallet first.
        if (!(error instanceof mongo.MongoServerError && error.code === 11000 && error.keyPattern?.userId === 1)) throw error;
        result = await transact();
      }
    } catch (error) {
      if (!(error instanceof mongo.MongoServerError && error.code === 11000 &&
          error.keyPattern?.investorId === 1 && error.keyPattern?.idempotencyKey === 1)) throw error;
      const winner = await this.investments.findOne(identity).exec();
      if (!winner) throw error;
      result = await this.replay(winner, campaignId, dto.units);
    }

    await this.delivery.deliver(result.receipt.investment._id);
    if (result.funded) await this.lifecycleDelivery.deliverFunded(campaignId);
    return result;
  }

  private async replay(
    investment: Investment & { _id: Types.ObjectId; createdAt: Date },
    campaignId: Types.ObjectId,
    units: number,
    session?: ClientSession,
  ) {
    if (!investment.campaignId.equals(campaignId) || investment.units !== units) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_KEY_REUSED', message: 'This request key already belongs to a different purchase.',
      });
    }
    const debit = await this.transactions.findOne({
      investmentId: investment._id, userId: investment.investorId, type: TransactionType.InvestmentDebit,
    }).session(session ?? null).exec();
    const remaining = investment.campaignRemainingUnitsAfter ?? (await this.campaigns.findById(campaignId)
      .select('remainingUnits').session(session ?? null).exec())?.remainingUnits;
    if (!debit || remaining === undefined) {
      throw new ConflictException({ code: 'RECEIPT_UNAVAILABLE', message: 'The existing purchase receipt is incomplete.' });
    }
    return { replayed: true, receipt: this.receipt(investment, debit.balanceAfter, remaining), funded: false };
  }

  private receipt(
    investment: Investment & { _id: Types.ObjectId; createdAt: Date },
    walletBalance: number,
    campaignRemainingUnits: number,
  ) {
    const { _id, campaignId, units, unitPriceAtPurchase, totalCost, createdAt, status, receiptNumber } = investment;
    return {
      investment: { _id, campaignId, units, unitPriceAtPurchase, totalCost, createdAt, status },
      receiptNumber, walletBalance, campaignRemainingUnits,
    };
  }
}
