import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ApplicationStatus } from '../../common/enums';

export class ApplicationQueueDto {
  /** Omitted: applications awaiting review. `all`: every application. */
  @IsOptional()
  @IsIn([...Object.values(ApplicationStatus), 'all'])
  status?: ApplicationStatus | 'all';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page = 1;
}
