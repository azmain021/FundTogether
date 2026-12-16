import { Transform } from 'class-transformer';
import { IsISO8601, IsOptional, Matches } from 'class-validator';

const isoDate = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const EmptyAsUndefined = () => Transform(({ value }: { value: unknown }) => value === '' ? undefined : value);

export class ReportRangeDto {
  @EmptyAsUndefined()
  @IsOptional()
  @Matches(isoDate)
  @IsISO8601({ strict: true, strictSeparator: true })
  from?: string;

  @EmptyAsUndefined()
  @IsOptional()
  @Matches(isoDate)
  @IsISO8601({ strict: true, strictSeparator: true })
  to?: string;
}
