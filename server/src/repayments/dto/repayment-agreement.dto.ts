import { Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, Max, Min, ValidateNested } from 'class-validator';
import { repaymentFrequencies } from '../repayment-calculator';
import type { RepaymentAgreement } from '../repayment-calculator';

export class RepaymentAgreementDto implements RepaymentAgreement {
  @IsInt()
  @Min(0)
  @Max(3000)
  annualReturnRateBps: number;

  @IsInt()
  @Min(3)
  @Max(36)
  investmentDurationMonths: number;

  @IsInt()
  @IsIn(repaymentFrequencies)
  repaymentFrequencyMonths: number;

  @IsIn(['at_maturity'])
  principalRepaymentType: 'at_maturity';
}

export class RepaymentPreviewDto {
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  principal: number;

  @IsObject()
  @ValidateNested()
  @Type(() => RepaymentAgreementDto)
  agreement: RepaymentAgreementDto;
}
