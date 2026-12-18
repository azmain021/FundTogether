import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { Wallet } from './wallet.schema';

@Schema({ collection: 'transfers', timestamps: true, versionKey: false })
export class WalletTransfer {
  @Prop({ required: true, trim: true, maxlength: 200, unique: true, immutable: true })
  reference: string;

  @Prop({ type: Types.ObjectId, ref: Wallet.name, required: true, immutable: true })
  sourceWalletId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Wallet.name, required: true, immutable: true })
  destinationWalletId: Types.ObjectId;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger, immutable: true })
  amount: number;

  @Prop({ type: Types.ObjectId, ref: 'Investment', immutable: true })
  investmentId?: Types.ObjectId;
}

export const WalletTransferSchema = SchemaFactory.createForClass(WalletTransfer);
