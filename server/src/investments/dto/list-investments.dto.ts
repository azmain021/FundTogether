import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';

export class ListInvestmentsDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsMongoId()
  campaignId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page?: number;
}
