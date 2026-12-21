import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export enum DepositStatus {
  Pending = 'pending',
  Approved = 'approved',
  Rejected = 'rejected',
}

export enum BusinessFundsSource {
  Deposit = 'simulated_external_funding',
  Withdrawal = 'simulated_withdrawal',
}

@Schema({ collection: 'business_deposits', timestamps: true, versionKey: false })
export class BusinessDeposit {
  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  businessId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  ownerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  walletId: Types.ObjectId;
  @Prop({ required: true, immutable: true })
  idempotencyKey: string;
  @Prop({ required: true, min: 1, validate: Number.isSafeInteger, immutable: true })
  amount: number;
  @Prop({ required: true, trim: true, maxlength: 1000, immutable: true })
  reason: string;
  @Prop({ required: true, enum: Object.values(BusinessFundsSource), default: BusinessFundsSource.Deposit, immutable: true })
  source: BusinessFundsSource;
  @Prop({ enum: Object.values(DepositStatus), default: DepositStatus.Pending, required: true })
  status: DepositStatus;
  @Prop({ type: Types.ObjectId })
  decidedBy?: Types.ObjectId;
  @Prop({ type: Date })
  decidedAt?: Date;
  @Prop({ trim: true, maxlength: 1000 })
  decisionReason?: string;
  @Prop({ type: Types.ObjectId })
  transactionId?: Types.ObjectId;
}
export const BusinessDepositSchema = SchemaFactory.createForClass(BusinessDeposit);
BusinessDepositSchema.index({ businessId: 1, idempotencyKey: 1 }, { unique: true });
BusinessDepositSchema.index({ ownerId: 1, createdAt: -1 });
BusinessDepositSchema.index({ status: 1, createdAt: -1 });
