import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { agreementSnapshot, repaymentFrequencies, validRepaymentAgreement } from '../repayment-calculator';
import type { RepaymentAgreement } from '../repayment-calculator';

@Schema({ _id: false })
class StoredRepaymentAgreement implements RepaymentAgreement {
  @Prop({ required: true, min: 0, max: 3000, validate: Number.isInteger })
  annualReturnRateBps: number;

  @Prop({ required: true, min: 3, max: 36, validate: Number.isInteger })
  investmentDurationMonths: number;

  @Prop({ required: true, type: Number, enum: repaymentFrequencies })
  repaymentFrequencyMonths: number;

  @Prop({ required: true, type: String, enum: ['at_maturity'] })
  principalRepaymentType: 'at_maturity';
}

export const RepaymentAgreementSchema = SchemaFactory.createForClass(StoredRepaymentAgreement);
RepaymentAgreementSchema.pre('validate', function () {
  if (!validRepaymentAgreement(agreementSnapshot(this))) this.invalidate('investmentDurationMonths', 'Repayment duration and frequency must divide exactly.');
});

export const ImmutableRepaymentAgreementSchema = RepaymentAgreementSchema.clone();
for (const path of ['annualReturnRateBps', 'investmentDurationMonths', 'repaymentFrequencyMonths', 'principalRepaymentType']) {
  ImmutableRepaymentAgreementSchema.path(path).immutable(true);
}
