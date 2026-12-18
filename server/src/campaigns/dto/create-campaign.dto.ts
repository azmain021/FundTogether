import { IsInt, IsMongoId, IsNotEmpty, IsObject, IsString, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { Trim } from '../../common/transforms';
import { RepaymentAgreementDto } from '../../repayments/dto/repayment-agreement.dto';

// Request shape for POST /api/campaigns. totalUnits, remainingUnits, status and
// version are computed by CampaignsService and rejected if sent.
export class CreateCampaignDto {
  @IsMongoId()
  businessId: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @Trim()
  @IsString()
  @MinLength(50)
  @MaxLength(5000)
  description: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  purpose: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  useOfFunds: string;

  // Whole virtual taka (D-07).
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  fundingTarget: number;

  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  unitPrice: number;

  // D-05: campaigns last 7–90 days.
  @IsInt()
  @Min(7)
  @Max(90)
  durationDays: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => RepaymentAgreementDto)
  repaymentAgreement?: RepaymentAgreementDto;
}
