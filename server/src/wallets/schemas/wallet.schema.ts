import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { User } from '../../users/schemas/user.schema';
import { WalletAccountType } from '../../common/enums';

@Schema({ collection: 'wallets', timestamps: true, versionKey: false })
export class Wallet {
  @Prop({ type: String, enum: Object.values(WalletAccountType), default: WalletAccountType.Investor, required: true, immutable: true })
  accountType: WalletAccountType;

  @Prop({ type: Types.ObjectId, ref: User.name, immutable: true })
  userId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Business', immutable: true })
  businessId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Campaign', immutable: true })
  campaignId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, immutable: true })
  repaymentPaymentId?: Types.ObjectId;

  @Prop({ required: true, min: 0, validate: Number.isSafeInteger })
  balance: number;
}

export const WalletSchema = SchemaFactory.createForClass(Wallet);
WalletSchema.pre('validate', function () {
  const valid = this.accountType === WalletAccountType.Investor
    ? this.userId && !this.businessId && !this.campaignId
    : this.accountType === WalletAccountType.Business
      ? this.businessId && !this.userId && !this.campaignId
      : this.campaignId && !this.userId && !this.businessId;
  const reserve = this.accountType === WalletAccountType.RepaymentReserve;
  if (reserve ? !this.repaymentPaymentId || this.userId || this.businessId || this.campaignId : !valid || this.repaymentPaymentId) {
    this.invalidate('accountType', 'Account must have exactly one matching owner');
  }
});
for (const field of ['userId', 'businessId', 'campaignId', 'repaymentPaymentId'] as const) {
  WalletSchema.index({ [field]: 1 }, {
    name: `wallet_${field}_unique`, unique: true, partialFilterExpression: { [field]: { $type: 'objectId' } },
  });
}
