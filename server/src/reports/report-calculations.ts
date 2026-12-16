import { BadRequestException } from '@nestjs/common';
import type { ReportRangeDto } from './dto/report-range.dto';

export function reportRange(query: ReportRangeDto) {
  const from = query.from ? new Date(query.from) : undefined;
  const to = query.to ? new Date(query.to.length === 10 ? `${query.to}T23:59:59.999Z` : query.to) : undefined;
  if ((from && !Number.isFinite(from.getTime())) || (to && !Number.isFinite(to.getTime())) || (from && to && from > to)) {
    throw new BadRequestException('Provide a valid date range with from on or before to');
  }
  return { from, to };
}

export type ReportRange = ReturnType<typeof reportRange>;

export function dateBounds(range: ReportRange) {
  return { ...(range.from && { $gte: range.from }), ...(range.to && { $lte: range.to }) };
}

export function dateFilter(field: string, range: ReportRange) {
  if (!range.from && !range.to) return {};
  return { [field]: dateBounds(range) };
}

export function statusBreakdown(statuses: readonly string[], rows: { _id: string; count: number }[]) {
  const counts = new Map(rows.map(row => [row._id, row.count]));
  const breakdown = statuses.map(status => ({ status, count: counts.get(status) ?? 0 }));
  const unknown = rows.filter(row => !statuses.includes(row._id)).reduce((total, row) => total + row.count, 0);
  if (unknown) breakdown.push({ status: 'unknown', count: unknown });
  return breakdown;
}

export function reviewRates(approved: number, rejected: number) {
  const decided = approved + rejected;
  return { approved, rejected, approvalRate: decided ? approved / decided * 100 : null, rejectionRate: decided ? rejected / decided * 100 : null };
}
