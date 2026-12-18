import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { Campaign } from '../../campaigns/schemas/campaign.schema';
import { CampaignFinancialModel, InvestmentStatus } from '../../common/enums';
import { User } from '../../users/schemas/user.schema';
import type { RepaymentAgreement } from '../../repayments/repayment-calculator';
import { ImmutableRepaymentAgreementSchema } from '../../repayments/schemas/repayment-agreement.schema';

export const INVESTMENT_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

@Schema({ _id: false })
class PendingInvestmentNotifications {
  @Prop({ type: Types.ObjectId, required: true })
  ownerId: Types.ObjectId;

  @Prop({ required: true })
  campaignTitle: string;

  @Prop({ type: Types.ObjectId, required: true })
  ownerNotificationId: Types.ObjectId;
}
const PendingInvestmentNotificationsSchema = SchemaFactory.createForClass(PendingInvestmentNotifications);


@Schema({ collection: 'investments', timestamps: true, versionKey: false })
export class Investment {
  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  investorId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Campaign.name, required: true })
  campaignId: Types.ObjectId;

  @Prop({ required: true, min: 1, max: 10_000, validate: Number.isSafeInteger })
  units: number;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger })
  unitPriceAtPurchase: number;

  @Prop({
    required: true,
    min: 1,
    validate(this: Investment, value: number) {
      return Number.isSafeInteger(value) && value === this.units * this.unitPriceAtPurchase;
    },
  })
  totalCost: number;

  @Prop({ required: true, trim: true, unique: true })
  receiptNumber: string;

  @Prop({
    required: true,
    lowercase: true,
    match: INVESTMENT_KEY_PATTERN,
  })
  idempotencyKey: string;

  @Prop({ type: String, enum: Object.values(InvestmentStatus), default: InvestmentStatus.Confirmed })
  status: InvestmentStatus;

  @Prop({ type: String, enum: Object.values(CampaignFinancialModel), default: CampaignFinancialModel.Legacy, immutable: true })
  financialModel: CampaignFinancialModel;

  @Prop({ type: ImmutableRepaymentAgreementSchema, immutable: true })
  repaymentAgreement?: RepaymentAgreement;

  @Prop({ type: Types.ObjectId, ref: 'WalletTransfer', immutable: true })
  purchaseTransferId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'WalletTransfer' })
  refundTransferId?: Types.ObjectId;

  @Prop()
  refundedAt?: Date;

  @Prop({ type: Date })
  repaidAt?: Date;

  @Prop({ min: 0, validate: Number.isSafeInteger })
  campaignRemainingUnitsAfter?: number;

  @Prop({ type: PendingInvestmentNotificationsSchema })
  pendingNotifications?: PendingInvestmentNotifications;

  createdAt: Date;
}

export const InvestmentSchema = SchemaFactory.createForClass(Investment);
// Mongoose's immutable parent path alone cannot prevent a dotted query update
// to an embedded document. Existing investments only change workflow metadata.
const agreementPath = (path: string) => path === 'repaymentAgreement' || path.startsWith('repaymentAgreement.');
InvestmentSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], function () {
  const update = this.getUpdate();
  if (!update) return;
  if (Array.isArray(update)) throw new Error('Investment agreement snapshots cannot be changed using update pipelines');
  for (const [operator, value] of Object.entries(update)) {
    if (agreementPath(operator)) throw new Error('Investment repayment agreement is immutable');
    if (operator.startsWith('$') && value && typeof value === 'object' && Object.entries(value).some(([path, destination]) =>
      agreementPath(path) || (operator === '$rename' && typeof destination === 'string' && agreementPath(destination)))) {
      throw new Error('Investment repayment agreement is immutable');
    }
  }
});
InvestmentSchema.pre(['replaceOne', 'findOneAndReplace'], function () {
  throw new Error('Investment records cannot be replaced');
});
InvestmentSchema.pre('save', function () {
  if (!this.isNew && this.isModified('repaymentAgreement')) throw new Error('Investment repayment agreement is immutable');
});
InvestmentSchema.index({ investorId: 1, idempotencyKey: 1 }, { unique: true });
InvestmentSchema.index({ investorId: 1, createdAt: -1 });
InvestmentSchema.index({ campaignId: 1, createdAt: -1 });
InvestmentSchema.index({ campaignId: 1, status: 1, _id: 1 });
