import type { ReportsOverview } from './reports.service';

export function overviewCsv(report: ReportsOverview): string {
  type Row = [section: string, metric: string, dimension: string, value: string | number | null, unit: string];
  const rows: Row[] = [
    ['section', 'metric', 'dimension', 'value', 'unit'],
    ['report', 'generated_at', '', report.generatedAt, 'utc'],
    ['report', 'from', '', report.range.from, 'utc'],
    ['report', 'to', '', report.range.to, 'utc'],
    ['applications', 'pending', '', report.backlog.pendingCount, 'count'],
    ['applications', 'oldest_pending_age', '', report.backlog.oldestPendingAgeMs, 'milliseconds'],
    ['applications', 'average_turnaround', '', report.backlog.averageTurnaroundMs, 'milliseconds'],
    ['applications', 'decided', '', report.backlog.decidedCount, 'count'],
    ['campaign_reviews', 'approved', '', report.campaignReviews.approved, 'count'],
    ['campaign_reviews', 'rejected', '', report.campaignReviews.rejected, 'count'],
    ['campaign_reviews', 'approval_rate', '', report.campaignReviews.approvalRate, 'percent'],
    ['campaign_reviews', 'rejection_rate', '', report.campaignReviews.rejectionRate, 'percent'],
    ['investments', 'volume', '', report.investments.amount, 'virtual_taka'],
    ['investments', 'purchases', '', report.investments.count, 'count'],
    ['investments', 'active_investors', '', report.activeInvestors, 'count'],
  ];
  for (const item of report.businesses) rows.push(['businesses', 'status', item.status, item.count, 'count']);
  for (const item of report.campaigns) rows.push(['campaigns', 'status', item.status, item.count, 'count']);
  for (const item of report.backlog.byStatus) {
    rows.push(['applications', 'pending', item.status, item.count, 'count']);
    rows.push(['applications', 'oldest_pending_age', item.status, item.oldestAgeMs, 'milliseconds']);
  }
  for (const day of report.investments.daily) {
    rows.push(['investments_daily', 'volume', day.date, day.amount, 'virtual_taka']);
    rows.push(['investments_daily', 'purchases', day.date, day.count, 'count']);
  }
  for (const item of report.topSectors) rows.push(['funding_by_sector', 'volume', item.sector, item.amount, 'virtual_taka']);
  for (const [metric, amount] of Object.entries(report.financial ?? {})) rows.push(['financial', metric, '', String(amount), 'virtual_taka']);
  return rows.map(row => row.map(value => {
    const cell = String(value ?? '');
    return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
  }).join(',')).join('\r\n') + '\r\n';
}
