import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import type { ClientSession, PipelineStage } from 'mongoose';
import { AuditEvent } from '../audit/schemas/audit-event.schema';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { BusinessesService } from '../businesses/businesses.service';
import { campaignStatusAt } from '../campaigns/campaign-status';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { AuditAction, CampaignStatus, InvestmentStatus } from '../common/enums';
import { Investment } from '../investments/schemas/investment.schema';
import { Watchlist } from '../watchlists/schemas/watchlist.schema';
import { analyticsPeriod, DAY_MS, dhakaDate } from './analytics-range';
import type { AnalyticsRangeDto } from './analytics-range';

export interface PurchaseTotals {
  units: number;
  amount: string;
  purchases: number;
}

interface Activity {
  daily: Array<PurchaseTotals & { date: string }>;
  campaigns: Array<PurchaseTotals & { _id: Types.ObjectId }>;
  investors: Array<{ unique: number; repeat: number }>;
}

const emptyTotals: PurchaseTotals = { units: 0, amount: '0', purchases: 0 };
const decimalTaka = { $toDecimal: { $toLong: '$totalCost' } };
const purchaseSums = {
  units: { $sum: '$units' },
  amount: { $sum: decimalTaka },
  purchases: { $sum: 1 },
};
const purchaseProjection = { units: 1, purchases: 1, amount: { $toString: '$amount' } } as const;

function percent(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round((1000 * numerator) / denominator) / 10 : 0;
}

function elapsedPercent(startsAt: Date | undefined, endsAt: Date | undefined, closedAt: Date | undefined, now: Date) {
  if (!startsAt || !endsAt || endsAt <= startsAt) return null;
  const duration = endsAt.getTime() - startsAt.getTime();
  const elapsed = Math.max(0, Math.min(duration, (closedAt ?? now).getTime() - startsAt.getTime()));
  // Active progress advances in completed days so the AI can reuse unchanged snapshots.
  return percent(closedAt || elapsed === duration ? elapsed : Math.floor(elapsed / DAY_MS) * DAY_MS, duration);
}

function averageTaka(amount: bigint, count: number) {
  if (!count) return null;
  const divisor = BigInt(count);
  const hundredths = (amount * 100n + divisor / 2n) / divisor;
  return `${hundredths / 100n}.${String(hundredths % 100n).padStart(2, '0')}`;
}

@Injectable()
export class AnalyticsMetricsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    @InjectModel(Watchlist.name) private readonly watchlists: Model<Watchlist>,
    @InjectModel(AuditEvent.name) private readonly audit: Model<AuditEvent>,
    private readonly businesses: BusinessesService,
  ) {}

  async read(businessId: Types.ObjectId, user: CurrentAccount, query: AnalyticsRangeDto, now: Date) {
    return this.connection.transaction(async session => {
      await this.businesses.findForUser(businessId, user, session);
      const period = analyticsPeriod(query, now);
      const campaignId = query.campaignId ? new Types.ObjectId(query.campaignId) : undefined;
      const campaigns = await this.campaigns.find({
        businessId,
        deletedAt: null,
        ...(campaignId ? { _id: campaignId } : {}),
      }).select('title status financialModel totalUnits remainingUnits fundingTarget unitPrice startsAt endsAt')
        .sort({ _id: 1 }).session(session).lean().exec();
      if (campaignId && !campaigns.length) throw new NotFoundException('Campaign not found in this business');

      const ids = campaigns.map(campaign => campaign._id);
      const match = {
        campaignId: { $in: ids },
        status: { $in: [InvestmentStatus.Confirmed, InvestmentStatus.Refunded, InvestmentStatus.FullyRepaid] },
        createdAt: { $gte: period.start, $lt: period.until },
      };
      const activity = await this.activity(match, session);
      const count = activity.campaigns.reduce((sum, row) => sum + row.purchases, 0);
      const amounts = count ? await this.amountStats(match, count, session) : null;
      const [watchlist] = ids.length ? await this.watchlists.aggregate<{ saved: number; converted: number }>([
        { $match: { campaignId: { $in: ids }, createdAt: { $lte: now } } },
        { $lookup: {
          from: this.investments.collection.name,
          let: { investor: '$investorId', campaign: '$campaignId', saved: '$createdAt' },
          pipeline: [
            { $match: {
              status: { $in: [InvestmentStatus.Confirmed, InvestmentStatus.Refunded, InvestmentStatus.FullyRepaid] },
              createdAt: match.createdAt,
              $expr: { $and: [
                { $eq: ['$investorId', '$$investor'] },
                { $eq: ['$campaignId', '$$campaign'] },
                { $gte: ['$createdAt', '$$saved'] },
              ] },
            } },
            { $limit: 1 },
            { $project: { _id: 1 } },
          ],
          as: 'purchases',
        } },
        { $group: {
          _id: null,
          saved: { $sum: 1 },
          converted: { $sum: { $cond: [{ $gt: [{ $size: '$purchases' }, 0] }, 1, 0] } },
        } },
      ]).session(session).exec() : [];

      const endings = await this.audit.aggregate<{ _id: Types.ObjectId; endedAt: Date }>([
        { $match: {
          entityType: 'campaign',
          entityId: { $in: ids },
          action: AuditAction.CampaignStatusChanged,
          'changes.status.after': { $in: [CampaignStatus.Funded, CampaignStatus.Cancelled, CampaignStatus.Closed] },
          createdAt: { $lte: now },
        } },
        { $group: { _id: '$entityId', endedAt: { $min: '$createdAt' } } },
      ]).session(session).exec();
      const endingByCampaign = new Map(endings.map(({ _id, endedAt }) => [_id.toHexString(), endedAt]));
      const periodByCampaign = new Map(activity.campaigns.map(({ _id, ...totals }) => [_id.toHexString(), totals]));

      const campaignMetrics = campaigns.map(campaign => {
        const id = campaign._id.toHexString();
        const sold = campaign.totalUnits - campaign.remainingUnits;
        return {
          id,
          title: campaign.title,
          status: campaignStatusAt(campaign, now),
          target: String(campaign.fundingTarget),
          totalUnits: campaign.totalUnits,
          sold,
          funded: (BigInt(sold) * BigInt(campaign.unitPrice)).toString(),
          fundedPercent: percent(sold, campaign.totalUnits),
          elapsedPercent: elapsedPercent(campaign.startsAt, campaign.endsAt, endingByCampaign.get(id), now),
          period: periodByCampaign.get(id) ?? emptyTotals,
        };
      });

      const dailyByDate = new Map(activity.daily.map(({ date, ...totals }) => [date, totals]));
      const daily = Array.from({ length: period.days }, (_, index) => {
        const date = dhakaDate(new Date(period.start.getTime() + index * DAY_MS));
        return { date, ...(dailyByDate.get(date) ?? emptyTotals) };
      });
      const amount = activity.campaigns.reduce((sum, row) => sum + BigInt(row.amount), 0n);
      const investors = activity.investors[0];
      return {
        asOf: now.toISOString(),
        range: { from: period.from, to: period.to, timezone: 'Asia/Dhaka' as const },
        campaignId: campaignId?.toHexString() ?? null,
        totals: {
          amount: amount.toString(),
          units: activity.campaigns.reduce((sum, row) => sum + row.units, 0),
          purchases: count,
          uniqueInvestors: investors?.unique ?? 0,
          repeatInvestors: investors?.repeat ?? 0,
          average: averageTaka(amount, count),
          median: amounts?.median ?? null,
          largest: amounts?.largest ?? null,
        },
        watchlist: {
          saved: watchlist?.saved ?? 0,
          converted: watchlist?.converted ?? 0,
          conversionPercent: watchlist?.saved ? percent(watchlist.converted, watchlist.saved) : null,
        },
        daily,
        campaigns: campaignMetrics,
      };
    }, { readConcern: { level: 'snapshot' } });
  }

  private async activity(match: PipelineStage.Match['$match'], session: ClientSession) {
    const [activity] = await this.investments.aggregate<Activity>([
      { $match: match },
      { $facet: {
        daily: [
          { $group: {
            _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'Asia/Dhaka' } },
            ...purchaseSums,
          } },
          { $project: { _id: 0, date: '$_id', ...purchaseProjection } },
        ],
        campaigns: [
          { $group: { _id: '$campaignId', ...purchaseSums } },
          { $project: purchaseProjection },
        ],
        investors: [
          { $group: { _id: '$investorId', count: { $sum: 1 } } },
          { $group: {
            _id: null,
            unique: { $sum: 1 },
            repeat: { $sum: { $cond: [{ $gte: ['$count', 2] }, 1, 0] } },
          } },
          { $project: { _id: 0, unique: 1, repeat: 1 } },
        ],
      } },
    ]).session(session).exec();
    return activity;
  }

  private async amountStats(match: PipelineStage.Match['$match'], count: number, session: ClientSession) {
    const [stats] = await this.investments.aggregate<{ median: string; largest: string }>([
      { $match: match },
      { $setWindowFields: {
        sortBy: { totalCost: 1 },
        output: { position: { $documentNumber: {} } },
      } },
      { $match: { position: { $in: [Math.floor((count + 1) / 2), Math.ceil((count + 1) / 2), count] } } },
      { $group: {
        _id: null,
        median: { $avg: { $cond: [{ $lte: ['$position', Math.ceil((count + 1) / 2)] }, decimalTaka, null] } },
        largest: { $max: '$totalCost' },
      } },
      { $project: { _id: 0, median: { $toString: '$median' }, largest: { $toString: { $toLong: '$largest' } } } },
    ]).session(session).exec();
    return stats;
  }
}

export type AnalyticsMetrics = Awaited<ReturnType<AnalyticsMetricsService['read']>>;
