import type { ReportsOverview } from '../api/reports';
import type { PublishedCampaign } from '../api/types';
import { formatVirtualTaka, numberFormat, reportLabel } from './report-format';

export const RECENT_DAYS = 30;

export type RankedRow = { key: string; label: string; value: number; display: string };

/** A campaign reduced to what the progress list draws. */
export type ProgressCampaign = { id: string; title: string; percent: number; summary: string };

/** UTC date strings for the last `count` days, oldest first, ending today. */
export function recentDates(count = RECENT_DAYS, now = new Date()) {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, index) => new Date(end - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10));
}

export function campaignStatusRows(report: ReportsOverview): RankedRow[] {
  return report.campaigns.map(row => ({ key: row.status, label: reportLabel(row.status), value: row.count, display: numberFormat.format(row.count) }));
}

export function sectorRows(report: ReportsOverview): RankedRow[] {
  return report.topSectors.map(row => ({ key: row.sector, label: reportLabel(row.sector), value: Number(row.amount), display: formatVirtualTaka(row.amount) }));
}

export function publishedProgress(campaign: PublishedCampaign): ProgressCampaign {
  const sold = campaign.totalUnits - campaign.remainingUnits;
  return {
    id: campaign._id, title: campaign.title,
    percent: campaign.totalUnits ? sold / campaign.totalUnits * 100 : 0,
    summary: [`${formatVirtualTaka(String(sold * campaign.unitPrice))} of ${formatVirtualTaka(String(campaign.fundingTarget))}`,
      campaign.businessSnapshot && reportLabel(campaign.businessSnapshot.sector)].filter(Boolean).join(' · '),
  };
}

/** Every date from `from` to `to` inclusive, as YYYY-MM-DD strings. */
export function datesBetween(from: string, to: string) {
  const dates: string[] = [];
  for (let day = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); day <= end; day += 86_400_000) dates.push(new Date(day).toISOString().slice(0, 10));
  return dates;
}

/** Shift a YYYY-MM-DD date by whole days. */
export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The window of the same length that ends the day before `dates` begins. */
export function previousWindow(dates: string[]) {
  return { from: shiftDate(dates[0], -dates.length), to: shiftDate(dates[0], -1) };
}

/** Plain-language change between two periods, or undefined when both are empty. */
export function changeText(current: number, previous: number, period = `the previous ${RECENT_DAYS} days`) {
  if (!current && !previous) return undefined;
  if (!previous) return `None in ${period}`;
  const change = Math.round((current - previous) / previous * 100);
  if (change === 0) return `Level with ${period}`;
  return `${change > 0 ? 'Up' : 'Down'} ${numberFormat.format(Math.abs(change))}% on ${period}`;
}

const verificationLabels: Record<string, string> = {
  approved: 'Verified', pending: 'Under review', changes_requested: 'Changes requested', rejected: 'Rejected', draft: 'Not yet submitted',
};

/** Display name for a business verification status. */
export function verificationLabel(status: string) {
  return verificationLabels[status] ?? reportLabel(status);
}
