import { IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CampaignStatus, ReviewDecision } from '../../common/enums';
import { Trim } from '../../common/transforms';
import { lifecycleStatuses } from '../campaign-status';

export class ReviewCampaignDto {
  @IsEnum(ReviewDecision)
  decision: ReviewDecision;

  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  version: number;

  @Trim()
  @ValidateIf((dto: ReviewCampaignDto) => dto.decision === ReviewDecision.Rejected || dto.feedback !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  feedback?: string;
}

export class CampaignReviewQueueDto {
  /** Omitted: pending review. `all`: every submitted campaign, drafts excluded. */
  @IsOptional()
  @IsIn([CampaignStatus.PendingReview, CampaignStatus.Rejected, ...lifecycleStatuses, 'all'])
  status?: CampaignStatus | 'all';
}
