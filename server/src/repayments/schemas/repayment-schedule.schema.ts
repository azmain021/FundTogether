import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { RepaymentAgreement } from '../repayment-calculator';
import { ImmutableRepaymentAgreementSchema } from './repayment-agreement.schema';

@Schema({ _id: false })
export class RepaymentInstallment {
  @Prop({ required: true, min: 1, max: 36, validate: Number.isSafeInteger })
  installmentNumber: number;

  @Prop({ required: true, min: 1, max: 36, validate: Number.isSafeInteger })
  monthsAfterSettlement: number;

  @Prop({ required: true, min: 0, validate: Number.isSafeInteger })
  returnAmount: number;

  @Prop({ required: true, min: 0, validate: Number.isSafeInteger })
  principalAmount: number;

  @Prop({ required: true, min: 0, validate: Number.isSafeInteger })
  totalAmount: number;
}

const InstallmentSchema = SchemaFactory.createForClass(RepaymentInstallment);

// Provisional obligations are recorded atomically with the investment. They become
// due-dated obligations only when the campaign's settlement anchor commits.
@Schema({ collection: 'repayment_schedules', timestamps: true, versionKey: false })
export class RepaymentSchedule {
  @Prop({ type: Types.ObjectId, ref: 'Investment', required: true, unique: true, immutable: true })
  investmentId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Campaign', required: true, immutable: true })
  campaignId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true })
  investorId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Business', required: true, immutable: true })
  businessId: Types.ObjectId;

  @Prop({ type: ImmutableRepaymentAgreementSchema, required: true, immutable: true })
  agreement: RepaymentAgreement;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger, immutable: true })
  principal: number;

  @Prop({ required: true, min: 0, validate: Number.isSafeInteger, immutable: true })
  totalReturn: number;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger, immutable: true })
  totalObligation: number;

  @Prop({ type: [InstallmentSchema], required: true, immutable: true })
  installments: RepaymentInstallment[];
}

export const RepaymentScheduleSchema = SchemaFactory.createForClass(RepaymentSchedule);
// Expected amounts are immutable. Later payment processing records actual
// payment outcomes separately from these agreed obligations.
RepaymentScheduleSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'], function () {
  throw new Error('Expected repayment schedules are immutable');
});
RepaymentScheduleSchema.pre('save', function () {
  if (!this.isNew && this.isModified()) throw new Error('Expected repayment schedules are immutable');
});
RepaymentScheduleSchema.index({ campaignId: 1, investmentId: 1 });
RepaymentScheduleSchema.index({ investorId: 1, campaignId: 1 });

@Schema({ _id: false })
class DatedInstallment extends RepaymentInstallment {
  @Prop({ required: true, type: Date })
  dueDate: Date;
}
const DatedInstallmentSchema = SchemaFactory.createForClass(DatedInstallment);

@Schema({ _id: false })
export class CampaignRepaymentSchedule {
  @Prop({ required: true, type: Date })
  maturityAt: Date;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger })
  investmentCount: number;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger })
  principal: number;

  @Prop({ required: true, min: 0, validate: Number.isSafeInteger })
  totalReturn: number;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger })
  totalObligation: number;

  @Prop({ type: [DatedInstallmentSchema], required: true })
  installments: DatedInstallment[];
}

export const CampaignRepaymentScheduleSchema = SchemaFactory.createForClass(CampaignRepaymentSchedule);
