import { createHash } from 'node:crypto';
import { HttpException, HttpStatus, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { BusinessesService } from '../businesses/businesses.service';
import { AnalyticsReportStatus } from '../common/enums';
import { AiInsightsService, PROMPT_VERSION } from './ai-insights.service';
import { AnalyticsMetricsService } from './analytics-metrics.service';
import { dhakaDate, dhakaMidnight } from './analytics-range';
import type { AnalyticsRangeDto } from './analytics-range';
import { AnalyticsReport } from './schemas/analytics-report.schema';

const DAILY_LIMIT = 5;
const HISTORY_PAGE_SIZE = 12;
const LEASE_MS = 45_000;
type StoredReport = AnalyticsReport & { _id: Types.ObjectId; createdAt?: Date };

function reportRow(report: StoredReport) {
  const expired = report.status === AnalyticsReportStatus.Generating &&
    !!report.leaseExpiresAt && report.leaseExpiresAt <= new Date();
  return {
    id: report._id.toHexString(),
    status: expired ? AnalyticsReportStatus.Failed : report.status,
    campaignId: report.campaignId?.toHexString() ?? null,
    campaignTitle: report.campaignTitle ?? null,
    range: { from: dhakaDate(report.periodFrom), to: dhakaDate(report.periodTo) },
    model: report.model,
    promptVersion: report.promptVersion,
    requestedAt: (report.createdAt ?? report.generatedAt).toISOString(),
    generatedAt: report.status === AnalyticsReportStatus.Generated ? report.generatedAt.toISOString() : null,
  };
}

function reportDetail(report: StoredReport) {
  return { ...reportRow(report), metrics: report.metrics, insights: report.insights ?? null };
}

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectModel(AnalyticsReport.name) private readonly reports: Model<AnalyticsReport>,
    private readonly businesses: BusinessesService,
    private readonly metrics: AnalyticsMetricsService,
    private readonly ai: AiInsightsService,
  ) {}

  async readMetrics(businessId: Types.ObjectId, user: CurrentAccount, query: AnalyticsRangeDto) {
    const metrics = await this.metrics.read(businessId, user, query, new Date());
    return { ...metrics, aiAvailable: this.ai.available };
  }

  async history(businessId: Types.ObjectId, user: CurrentAccount, before?: string) {
    await this.businesses.findForUser(businessId, user);
    const reports = await this.reports.find({
      businessId,
      ownerId: new Types.ObjectId(user.id),
      ...(before ? { _id: { $lt: new Types.ObjectId(before) } } : {}),
    }).select('-metrics -insights').sort({ _id: -1 }).limit(HISTORY_PAGE_SIZE + 1).lean().exec();
    const items = reports.slice(0, HISTORY_PAGE_SIZE).map(reportRow);
    return { items, next: reports.length > HISTORY_PAGE_SIZE ? items.at(-1)?.id ?? null : null };
  }

  async detail(reportId: Types.ObjectId, user: CurrentAccount) {
    const report = await this.reports.findById(reportId).lean().exec();
    if (!report) throw new NotFoundException('Analytics report not found');
    await this.businesses.findForUser(report.businessId, user);
    if (report.ownerId.toHexString() !== user.id) throw new NotFoundException('Analytics report not found');
    return reportDetail(report);
  }

  async generate(businessId: Types.ObjectId, user: CurrentAccount, query: AnalyticsRangeDto) {
    const metrics = await this.metrics.read(businessId, user, query, new Date());
    const model = this.ai.model;
    const { asOf: _, ...stableMetrics } = metrics;
    const metricsHash = digest(stableMetrics);
    const ownerId = new Types.ObjectId(user.id);
    const generationKey = digest([user.id, metricsHash, model, PROMPT_VERSION]);
    const scope = { businessId, ownerId, generationKey };
    // The two unique partial indexes are the concurrency controls for cache keys and daily slots.
    await this.reports.init();
    const now = new Date();
    await this.reports.updateMany({
      ...scope, status: AnalyticsReportStatus.Generating, leaseExpiresAt: { $lte: now },
    }, { $set: { status: AnalyticsReportStatus.Failed }, $unset: { leaseExpiresAt: 1 } }).exec();

    const findExisting = () => this.reports.findOne({
      ...scope, status: { $in: [AnalyticsReportStatus.Generating, AnalyticsReportStatus.Generated] },
    }).lean().exec();
    const existing = await findExisting();
    if (existing) return { report: reportDetail(existing), reused: true };
    if (!metrics.campaigns.length) throw new NotFoundException('Create a campaign before generating insights');
    if (!this.ai.available) throw new ServiceUnavailableException('AI insights are currently unavailable. You can still view the metrics.');

    const quotaDay = dhakaDate(now);
    const usedSlots = new Set(await this.reports.distinct('quotaSlot', { businessId, quotaDay }).exec());
    for (let quotaSlot = 0; quotaSlot < DAILY_LIMIT; quotaSlot++) {
      if (usedSlots.has(quotaSlot)) continue;
      let id: Types.ObjectId;
      try {
        const claimed = await this.reports.create({
          ...scope,
          campaignId: metrics.campaignId ? new Types.ObjectId(metrics.campaignId) : undefined,
          campaignTitle: metrics.campaignId ? metrics.campaigns[0].title : undefined,
          periodFrom: dhakaMidnight(metrics.range.from),
          periodTo: dhakaMidnight(metrics.range.to),
          metrics,
          metricsHash,
          model,
          promptVersion: PROMPT_VERSION,
          quotaDay,
          quotaSlot,
          status: AnalyticsReportStatus.Generating,
          leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
        });
        id = claimed._id;
      } catch (error) {
        if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 11000) throw error;
        const duplicate = await findExisting();
        if (duplicate) return { report: reportDetail(duplicate), reused: true };
        continue;
      }

      const insights = await this.ai.generate(metrics, model).catch(() => null);
      const finalized = await this.reports.findOneAndUpdate({
        _id: id,
        status: AnalyticsReportStatus.Generating,
      }, {
        $set: insights
          ? { status: AnalyticsReportStatus.Generated, insights, generatedAt: new Date() }
          : { status: AnalyticsReportStatus.Failed },
        $unset: { leaseExpiresAt: 1 },
      }, { returnDocument: 'after' }).lean().exec();
      const report = finalized ?? await this.reports.findById(id).lean().orFail().exec();
      return { report: reportDetail(report), reused: false };
    }

    const duplicate = await findExisting();
    if (duplicate) return { report: reportDetail(duplicate), reused: true };
    throw new HttpException('You have used all five report attempts for this business today. Try again after midnight Dhaka time.', HttpStatus.TOO_MANY_REQUESTS);
  }
}
