import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { TransactionType } from '../../common/enums';
import { Investment } from '../../investments/schemas/investment.schema';
import { User } from '../../users/schemas/user.schema';
import { Wallet } from './wallet.schema';

@Schema({ collection: 'transactions', timestamps: true, versionKey: false })
export class Transaction {
  @Prop({ type: Types.ObjectId, ref: Wallet.name, required: true })
  walletId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: User.name, required(this: Transaction) {
    return this.type === TransactionType.StarterCredit || this.type === TransactionType.InvestmentDebit;
  } })
  userId?: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(TransactionType), required: true })
  type: TransactionType;

  // Direction
  // Store positive amounts and infer direction from the type.
  @Prop({ required: true, min: 1, validate: Number.isSafeInteger })
  amount: number;

  @Prop({ required: true, min: 0, validate: Number.isSafeInteger })
  balanceAfter: number;

  @Prop({
    type: Types.ObjectId,
    ref: Investment.name,
    required(this: Transaction) {
      return this.type === TransactionType.InvestmentDebit || this.type === TransactionType.RepaymentCredit;
    },
  })
  investmentId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'WalletTransfer', immutable: true, required(this: Transaction) {
    return this.type === TransactionType.TransferDebit || this.type === TransactionType.TransferCredit || this.type === TransactionType.RepaymentCredit;
  } })
  transferId?: Types.ObjectId;

  @Prop({ trim: true, maxlength: 200, immutable: true, required(this: Transaction) {
    return this.type === TransactionType.TransferDebit || this.type === TransactionType.TransferCredit || this.type === TransactionType.RepaymentCredit || this.type === TransactionType.FixtureIncome || this.type === TransactionType.BusinessDeposit || this.type === TransactionType.BusinessWithdrawal;
  } })
  reference?: string;
}

export const TransactionSchema = SchemaFactory.createForClass(Transaction);
TransactionSchema.index({ userId: 1, createdAt: -1 });
TransactionSchema.index({ walletId: 1, createdAt: -1 });
TransactionSchema.index(
  { walletId: 1, type: 1 },
  { unique: true, partialFilterExpression: { type: TransactionType.StarterCredit } },
);
TransactionSchema.index(
  { investmentId: 1 },
  { name: 'investment_debit_unique', unique: true, partialFilterExpression: { investmentId: { $type: 'objectId' }, type: TransactionType.InvestmentDebit } },
);
TransactionSchema.index({ transferId: 1, type: 1 }, {
  unique: true, partialFilterExpression: { transferId: { $type: 'objectId' } },
});
TransactionSchema.index({ reference: 1 }, {
  name: 'fixture_income_reference_unique', unique: true, partialFilterExpression: { type: TransactionType.FixtureIncome },
});
TransactionSchema.index({ reference: 1 }, {
  name: 'business_deposit_reference_unique', unique: true, partialFilterExpression: { type: TransactionType.BusinessDeposit },
});
TransactionSchema.index({ reference: 1 }, {
  name: 'business_withdrawal_reference_unique', unique: true, partialFilterExpression: { type: TransactionType.BusinessWithdrawal },
});
