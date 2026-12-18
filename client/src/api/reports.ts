import { apiRequest, API_BASE_URL } from './client';
import type { FinancialActivity } from '../reports/FinancialOverview';

export type ReportStatus = { status: string; count: number };
export type PendingStatus = ReportStatus & { oldestAgeMs: number | null };
export type InvestmentDay = { date: string; amount: string; count: number };

export type ReportsOverview = {
  financial?: FinancialActivity;
  generatedAt: string;
  range: { from: string | null; to: string | null };
  businesses: ReportStatus[];
  backlog: { pendingCount: number; oldestPendingAgeMs: number | null; averageTurnaroundMs: number | null; decidedCount: number; byStatus: PendingStatus[] };
  campaigns: ReportStatus[];
  campaignReviews: { approved: number; rejected: number; approvalRate: number | null; rejectionRate: number | null };
  investments: { amount: string; count: number; daily: InvestmentDay[] };
  activeInvestors: number;
  topSectors: { sector: string; amount: string }[];
};

export function getReportsOverview(query: string, signal: AbortSignal) {
  return apiRequest<ReportsOverview>(`/admin/reports/overview${query ? `?${query}` : ''}`, { signal });
}

export function overviewCsvUrl(query: string) {
  return `${API_BASE_URL}/admin/reports/overview.csv${query ? `?${query}` : ''}`;
}
