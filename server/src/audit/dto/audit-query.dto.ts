import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsISO8601, IsMongoId, IsOptional, Matches, Max, Min } from 'class-validator';
import { AuditAction } from '../../common/enums';
import { auditEntityTypes } from '../audit-details';

const isoDate = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const IgnoreEmpty = () => Transform(({ value }: { value: unknown }) => value === '' ? undefined : value);

export class AuditPageDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(100_000)
  page?: number;
}

export class AuditQueryDto extends AuditPageDto {
  @IgnoreEmpty()
  @IsOptional()
  @IsMongoId()
  actorId?: string;

  @IgnoreEmpty()
  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @IgnoreEmpty()
  @IsOptional()
  @IsIn(auditEntityTypes)
  entityType?: typeof auditEntityTypes[number];

  @IgnoreEmpty()
  @IsOptional()
  @IsMongoId()
  entityId?: string;

  @IgnoreEmpty()
  @IsOptional()
  @Matches(isoDate)
  @IsISO8601({ strict: true, strictSeparator: true })
  from?: string;

  @IgnoreEmpty()
  @IsOptional()
  @Matches(isoDate)
  @IsISO8601({ strict: true, strictSeparator: true })
  to?: string;
}
