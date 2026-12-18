import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ collection: 'repayment_payments', timestamps: true, versionKey: false })
export class RepaymentPayment {
  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  campaignId: Types.ObjectId;
  @Prop({ required: true, immutable: true })
  installmentNumber: number;
  @Prop({ required: true, immutable: true })
  dueAt: Date;
  @Prop({ required: true, min: 0, validate: Number.isSafeInteger, immutable: true })
  amount: number;
  @Prop({ required: true, immutable: true })
  investmentCount: number;
  @Prop({ required: true, default: 0 })
  postedCount: number;
  @Prop({ required: true, default: 0 })
  postedAmount: number;
  @Prop({ type: Types.ObjectId })
  lastInvestmentId?: Types.ObjectId;
  @Prop({ type: Types.ObjectId })
  reserveWalletId?: Types.ObjectId;
  @Prop()
  fundedAt?: Date;
  @Prop()
  overdueAt?: Date;
  @Prop()
  paidAt?: Date;
  @Prop()
  defaultedAt?: Date;
  @Prop({ type: Types.ObjectId })
  defaultedBy?: Types.ObjectId;
  @Prop({ maxlength: 1000 })
  defaultReason?: string;
  @Prop({ type: Types.ObjectId })
  overdueNotificationCursor?: Types.ObjectId;
  @Prop({ type: Types.ObjectId })
  paidNotificationCursor?: Types.ObjectId;
  @Prop()
  overdueNotifiedAt?: Date;
  @Prop()
  paidNotifiedAt?: Date;
}
export const RepaymentPaymentSchema = SchemaFactory.createForClass(RepaymentPayment);
RepaymentPaymentSchema.index({ campaignId: 1, installmentNumber: 1 }, { unique: true });
RepaymentPaymentSchema.index({ overdueAt: 1, overdueNotifiedAt: 1 });
RepaymentPaymentSchema.index({ paidAt: 1, paidNotifiedAt: 1 });

@Schema({ collection: 'repayment_credits', timestamps: true, versionKey: false })
export class RepaymentCredit {
  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  paymentId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  investmentId: Types.ObjectId;
  @Prop({ required: true, immutable: true })
  installmentNumber: number;
  @Prop({ required: true, min: 0, validate: Number.isSafeInteger, immutable: true })
  amount: number;
  @Prop({ type: Types.ObjectId, immutable: true })
  transferId?: Types.ObjectId;
  @Prop({ required: true, immutable: true })
  paidAt: Date;
}
export const RepaymentCreditSchema = SchemaFactory.createForClass(RepaymentCredit);
RepaymentCreditSchema.index({ investmentId: 1, installmentNumber: 1 }, { unique: true });
RepaymentCreditSchema.index({ paymentId: 1 });
RepaymentCreditSchema.index({ paidAt: 1 });
