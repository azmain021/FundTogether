import { ConflictException, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { AuditAction, TransactionType, WalletAccountType } from '../common/enums';
import { Transaction } from './schemas/transaction.schema';
import { WalletTransfer } from './schemas/transfer.schema';
import { Wallet } from './schemas/wallet.schema';

export type TransferRequest = {
  reference: string;
  sourceWalletId: Types.ObjectId;
  destinationWalletId: Types.ObjectId;
  amount: number;
  investmentId?: Types.ObjectId;
};

@Injectable()
export class WalletTransferService {
  constructor(
    @InjectModel(Wallet.name) private readonly wallets: Model<Wallet>,
    @InjectModel(Transaction.name) private readonly transactions: Model<Transaction>,
    @InjectModel(WalletTransfer.name) private readonly transfers: Model<WalletTransfer>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditWriter,
  ) {}

  async prepare() {
    await Promise.all([this.wallets.init(), this.transactions.init(), this.transfers.init()]);
  }

  // Internal callers may compose the transfer with other domain writes in their own transaction.
  // The caller must abort the transaction if any transfer operation throws.
  async execute(input: TransferRequest) {
    await this.prepare();
    try {
      return await this.connection.transaction(session => this.transfer(input, session));
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        const existing = await this.transfers.findOne({ reference: input.reference }).exec();
        if (existing) return this.replay(existing, input);
      }
      throw error;
    }
  }

  async transfer(input: TransferRequest, session: ClientSession) {
    if (!session.inTransaction()) throw new Error('Transfers require an active transaction');
    const { sourceWalletId, destinationWalletId, amount, reference, investmentId } = input;
    if (!Number.isSafeInteger(amount) || amount <= 0 || sourceWalletId.equals(destinationWalletId) ||
      typeof reference !== 'string' || !reference.trim() || reference !== reference.trim() || reference.length > 200) {
      throw new ConflictException('Invalid transfer');
    }
    const existing = await this.transfers.findOne({ reference }).session(session).exec();
    if (existing) return this.replay(existing, input);

    const source = await this.wallets.findById(sourceWalletId).session(session).exec();
    const destination = await this.wallets.findById(destinationWalletId).session(session).exec();
    if (!source || !destination) throw new ConflictException('Transfer account is unavailable');
    if (!Number.isSafeInteger(source.balance) || source.balance < 0 ||
      !Number.isSafeInteger(destination.balance) || destination.balance < 0) {
      throw new ConflictException('Invalid stored account balance');
    }
    const allowed = source.accountType === WalletAccountType.Investor && destination.accountType === WalletAccountType.Escrow ||
      source.accountType === WalletAccountType.Escrow && [WalletAccountType.Investor, WalletAccountType.Business].includes(destination.accountType) ||
      source.accountType === WalletAccountType.Business && [WalletAccountType.Investor, WalletAccountType.RepaymentReserve].includes(destination.accountType) ||
      source.accountType === WalletAccountType.RepaymentReserve && destination.accountType === WalletAccountType.Investor;
    if (!allowed) throw new ConflictException('Unsupported account transfer');
    const purchase = source.accountType === WalletAccountType.Investor && destination.accountType === WalletAccountType.Escrow;
    const refund = source.accountType === WalletAccountType.Escrow && destination.accountType === WalletAccountType.Investor;
    const repayment = source.accountType === WalletAccountType.RepaymentReserve && destination.accountType === WalletAccountType.Investor;
    if (repayment && !investmentId) throw new ConflictException('Repayment transfers require an investment reference');
    if (investmentId && !purchase && !refund && !repayment) throw new ConflictException('Investment reference is invalid for this transfer');

    const debit = await this.wallets.findOneAndUpdate({ _id: sourceWalletId, balance: { $gte: amount } },
      { $inc: { balance: -amount } }, { session, returnDocument: 'after' }).exec();
    if (!debit) throw new ConflictException({ code: 'INSUFFICIENT_BALANCE', message: 'Insufficient virtual account balance' });
    const credit = await this.wallets.findOneAndUpdate({ _id: destinationWalletId, balance: { $gte: 0, $lte: Number.MAX_SAFE_INTEGER - amount } },
      { $inc: { balance: amount } }, { session, returnDocument: 'after' }).exec();
    if (!credit) throw new ConflictException('Destination balance exceeds the supported limit');

    const [transfer] = await this.transfers.create([input], { session });
    await this.transactions.create([
      { walletId: debit._id, userId: debit.userId, type: purchase && investmentId ? TransactionType.InvestmentDebit : TransactionType.TransferDebit, amount, balanceAfter: debit.balance, transferId: transfer._id, reference, investmentId },
      { walletId: credit._id, userId: credit.userId, type: repayment ? TransactionType.RepaymentCredit : TransactionType.TransferCredit, amount, balanceAfter: credit.balance, transferId: transfer._id, reference, investmentId },
    ], { session, ordered: true });
    await this.audit.record({ actor: { role: 'system' }, action: AuditAction.WalletTransfer, entityType: 'transfer', entityId: transfer._id }, session);
    return transfer;
  }

  private replay(existing: WalletTransfer & { _id: Types.ObjectId }, input: TransferRequest) {
    if (!existing.sourceWalletId.equals(input.sourceWalletId) || !existing.destinationWalletId.equals(input.destinationWalletId) || existing.amount !== input.amount ||
      existing.investmentId?.toHexString() !== input.investmentId?.toHexString()) {
      throw new ConflictException('Transfer reference already belongs to a different transaction');
    }
    return existing;
  }
}
