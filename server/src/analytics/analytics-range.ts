import { BadRequestException } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsISO8601, IsMongoId, IsOptional, Matches } from 'class-validator';

export const DAY_MS = 86_400_000;
const DHAKA_OFFSET_MS = 6 * 3_600_000;

const EmptyAsUndefined = () => Transform(({ value }: { value: unknown }) => value === '' ? undefined : value);

export class AnalyticsRangeDto {
  @EmptyAsUndefined()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  from?: string;

  @EmptyAsUndefined()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  to?: string;

  @EmptyAsUndefined()
  @IsOptional()
  @IsMongoId()
  campaignId?: string;
}

export class AnalyticsHistoryDto {
  @IsOptional()
  @IsMongoId()
  before?: string;
}

export function dhakaDate(date: Date) {
  return new Date(date.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

export function dhakaMidnight(day: string) {
  return new Date(`${day}T00:00:00+06:00`);
}

export function analyticsPeriod(query: AnalyticsRangeDto, now: Date) {
  const today = dhakaDate(now);
  const to = query.to ?? today;
  const end = dhakaMidnight(to);
  const from = query.from ?? dhakaDate(new Date(end.getTime() - 29 * DAY_MS));
  const start = dhakaMidnight(from);
  const days = (end.getTime() - start.getTime()) / DAY_MS + 1;

  if (!Number.isFinite(days) || days < 1 || days > 366 || to > today) {
    throw new BadRequestException('Choose a date range of up to 366 days ending today or earlier (Dhaka time).');
  }

  return { from, to, start, end, days, until: new Date(Math.min(end.getTime() + DAY_MS, now.getTime())) };
}
