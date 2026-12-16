import { apiRequest } from './client';
import type { CampaignStatus } from './types';

export type AnalyticsFilters = { from: string; to: string; campaignId: string };

type Activity = { amount: string; units: number; purchases: number };

export type AnalyticsMetrics = {
  asOf: string;
  range: { from: string; to: string; timezone: 'Asia/Dhaka' };
  campaignId: string | null;
  totals: Activity & {
    uniqueInvestors: number;
    repeatInvestors: number;
    average: string | null;
    median: string | null;
    largest: string | null;
  };
  watchlist: { saved: number; converted: number; conversionPercent: number | null };
  daily: Array<Activity & { date: string }>;
  campaigns: Array<{
    id: string;
    title: string;
    status: CampaignStatus;
    target: string;
    totalUnits: number;
    sold: number;
    funded: string;
    fundedPercent: number;
    elapsedPercent: number | null;
    period: Activity;
  }>;
};

export type AnalyticsReportRow = {
  id: string;
  status: 'generated' | 'failed' | 'generating';
  campaignId: string | null;
  campaignTitle: string | null;
  range: { from: string; to: string };
  model: string;
  promptVersion: string;
  requestedAt: string;
  generatedAt: string | null;
};

export type AnalyticsReport = AnalyticsReportRow & {
  metrics: AnalyticsMetrics;
  insights: { summary: string; highlights: string[]; concerns: string[]; suggestions: string[] } | null;
};

export type AnalyticsHistory = { items: AnalyticsReportRow[]; next: string | null };

function businessPath(businessId: string) {
  return `/analytics/businesses/${encodeURIComponent(businessId)}`;
}

export function getAnalyticsMetrics(businessId: string, filters: AnalyticsFilters, signal: AbortSignal) {
  const query = new URLSearchParams({ from: filters.from, to: filters.to });
  if (filters.campaignId) query.set('campaignId', filters.campaignId);
  return apiRequest<AnalyticsMetrics & { aiAvailable: boolean }>(`${businessPath(businessId)}/metrics?${query}`, { signal });
}

export function generateAnalyticsReport(businessId: string, filters: AnalyticsFilters, signal: AbortSignal) {
  return apiRequest<{ report: AnalyticsReport; reused: boolean }>(`${businessPath(businessId)}/reports`, {
    method: 'POST',
    body: { from: filters.from, to: filters.to, ...(filters.campaignId ? { campaignId: filters.campaignId } : {}) },
    signal,
  });
}

export function listAnalyticsReports(businessId: string, before: string | null, signal: AbortSignal) {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiRequest<AnalyticsHistory>(`${businessPath(businessId)}/reports${query}`, { signal });
}

export function getAnalyticsReport(id: string, signal: AbortSignal) {
  return apiRequest<AnalyticsReport>(`/analytics/reports/${encodeURIComponent(id)}`, { signal });
}
