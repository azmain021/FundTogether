import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, type PipelineStage } from 'mongoose';
import { Business } from '../businesses/schemas/business.schema';
import { CampaignReview } from '../campaigns/schemas/campaign-review.schema';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { ApplicationStatus, BusinessSector, CampaignStatus, InvestmentStatus, ReviewDecision, VerificationStatus } from '../common/enums';
import { Investment } from '../investments/schemas/investment.schema';
import { BusinessApplication } from '../onboarding/schemas/onboarding.schema';
import type { ReportRangeDto } from './dto/report-range.dto';
import { dateBounds, dateFilter, reportRange, reviewRates, statusBreakdown, type ReportRange } from './report-calculations';
import { FinancialOverviewService } from './financial-overview.service';

type CountGroup = { _id: string; count: number };
type Volume = { amount: string; count: number };
type BacklogResult = {
  pending: (CountGroup & { oldest: Date })[];
  turnaround: { averageMs: number; count: number }[];
};
type InvestmentResult = {
  totals: Volume[];
  daily: (Volume & { date: string })[];
  activeInvestors: { count: number }[];
  sectors: { sector: string; amount: string }[];
};

const pendingStatuses = [ApplicationStatus.Submitted, ApplicationStatus.UnderReview];

function applicationPipeline(range: ReportRange): PipelineStage[] {
  return [{ $facet: {
    pending: [
      { $match: { status: { $in: pendingStatuses }, ...dateFilter('submittedAt', range) } },
      { $group: { _id: '$status', count: { $sum: 1 }, oldest: { $min: '$submittedAt' } } },
    ],
    turnaround: [
      { $match: {
        status: { $in: [ApplicationStatus.Approved, ApplicationStatus.Rejected] },
        submittedAt: { $type: 'date' },
        decidedAt: { $type: 'date', ...dateBounds(range) },
        $expr: { $gte: ['$decidedAt', '$submittedAt'] },
      } },
      { $group: { _id: null, averageMs: { $avg: { $subtract: ['$decidedAt', '$submittedAt'] } }, count: { $sum: 1 } } },
    ],
  } }];
}

function investmentPipeline(range: ReportRange, campaignCollection: string, businessCollection: string): PipelineStage[] {
  // Stored purchase costs are whole taka. Preserve integer precision before summing.
  const amount = { $sum: { $toDecimal: { $toLong: '$totalCost' } } };
  return [
    { $match: { status: { $in: [InvestmentStatus.Confirmed, InvestmentStatus.Refunded, InvestmentStatus.FullyRepaid] }, ...dateFilter('createdAt', range) } },
    { $facet: {
      totals: [
        { $group: { _id: null, amount, count: { $sum: 1 } } },
        { $project: { _id: 0, amount: { $toString: '$amount' }, count: 1 } },
      ],
      daily: [
        { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'UTC' } }, amount, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, date: '$_id', amount: { $toString: '$amount' }, count: 1 } },
      ],
      activeInvestors: [{ $group: { _id: '$investorId' } }, { $count: 'count' }],
      sectors: [
        { $group: { _id: '$campaignId', amount } },
        { $lookup: { from: campaignCollection, localField: '_id', foreignField: '_id', as: 'campaign',
          pipeline: [{ $project: { 'businessSnapshot.sector': 1, businessId: 1 } }] } },
        { $unwind: { path: '$campaign', preserveNullAndEmptyArrays: true } },
        { $lookup: { from: businessCollection, localField: 'campaign.businessId', foreignField: '_id', as: 'business',
          pipeline: [{ $project: { sector: 1 } }] } },
        { $set: { sector: { $ifNull: ['$campaign.businessSnapshot.sector', { $first: '$business.sector' }, null] } } },
        { $group: { _id: { $cond: [{ $in: ['$sector', Object.values(BusinessSector)] }, '$sector', 'unknown'] }, amount: { $sum: '$amount' } } },
        { $sort: { amount: -1, _id: 1 } },
        { $limit: 5 },
        { $project: { _id: 0, sector: '$_id', amount: { $toString: '$amount' } } },
      ],
    } },
  ];
}

@Injectable()
export class ReportsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(BusinessApplication.name) private readonly applications: Model<BusinessApplication>,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(CampaignReview.name) private readonly reviews: Model<CampaignReview>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    private readonly financial: FinancialOverviewService,
  ) {}

  async overview(query: ReportRangeDto) {
    const range = reportRange(query);
    return this.connection.transaction(async session => {
      // Keep the current statuses and activity totals on one database snapshot.
      const generatedAt = new Date();
      const businessStatuses = await this.businesses.aggregate<CountGroup>([
        { $match: { deletedAt: null, ...dateFilter('createdAt', range) } },
        { $group: { _id: '$verificationStatus', count: { $sum: 1 } } },
      ]).session(session).exec();
      const [backlog] = await this.applications.aggregate<BacklogResult>(applicationPipeline(range)).session(session).exec();
      const campaignStatuses = await this.campaigns.aggregate<CountGroup>([
        { $match: { deletedAt: null, ...dateFilter('createdAt', range) } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).session(session).exec();
      const decisions = await this.reviews.aggregate<CountGroup>([
        { $match: { decision: { $in: Object.values(ReviewDecision) }, ...dateFilter('createdAt', range) } },
        { $group: { _id: '$decision', count: { $sum: 1 } } },
      ]).session(session).exec();
      const [investment] = await this.investments.aggregate<InvestmentResult>(
        investmentPipeline(range, this.campaigns.collection.name, this.businesses.collection.name),
      ).session(session).exec();

      const pendingRows = pendingStatuses.map(status => {
        const row = backlog.pending.find(item => item._id === status);
        return { status, count: row?.count ?? 0, oldestAgeMs: row?.oldest ? Math.max(0, +generatedAt - +row.oldest) : null };
      });
      const oldestAges = pendingRows.flatMap(row => row.oldestAgeMs === null ? [] : [row.oldestAgeMs]);
      return {
        financial: await this.financial.activity(range, session),
        generatedAt: generatedAt.toISOString(),
        range: { from: range.from?.toISOString() ?? null, to: range.to?.toISOString() ?? null },
        businesses: statusBreakdown(Object.values(VerificationStatus), businessStatuses),
        backlog: {
          pendingCount: pendingRows.reduce((total, row) => total + row.count, 0),
          oldestPendingAgeMs: oldestAges.length ? Math.max(...oldestAges) : null,
          averageTurnaroundMs: backlog.turnaround[0]?.averageMs ?? null,
          decidedCount: backlog.turnaround[0]?.count ?? 0,
          byStatus: pendingRows,
        },
        campaigns: statusBreakdown(Object.values(CampaignStatus), campaignStatuses),
        campaignReviews: reviewRates(
          decisions.find(row => row._id === ReviewDecision.Approved)?.count ?? 0,
          decisions.find(row => row._id === ReviewDecision.Rejected)?.count ?? 0,
        ),
        investments: { ...(investment.totals[0] ?? { count: 0, amount: '0' }), daily: investment.daily },
        activeInvestors: investment.activeInvestors[0]?.count ?? 0,
        topSectors: investment.sectors,
      };
    }, { readConcern: { level: 'snapshot' } });
  }
}

export type ReportsOverview = Awaited<ReturnType<ReportsService['overview']>>;
