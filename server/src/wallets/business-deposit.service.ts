import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { Business } from '../businesses/schemas/business.schema';
import { AuditAction, NotificationType, TransactionType, UserRole, VerificationStatus, WalletAccountType } from '../common/enums';
import { NotificationDelivery } from '../notifications/notification-delivery.service';
import { BusinessDeposit, BusinessFundsSource, DepositStatus } from './schemas/business-deposit.schema';
import { Transaction } from './schemas/transaction.schema';
import { Wallet } from './schemas/wallet.schema';
import { WalletAccountsService } from './wallet-accounts.service';

type Actor = { id: Types.ObjectId; role: UserRole };

function sourceFilter(source: BusinessFundsSource) {
  return source === BusinessFundsSource.Withdrawal ? source : { $ne: BusinessFundsSource.Withdrawal };
}

// Banking
@Injectable()
export class BusinessDepositService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(BusinessDeposit.name) private readonly deposits: Model<BusinessDeposit>,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(Wallet.name) private readonly wallets: Model<Wallet>,
    @InjectModel(Transaction.name) private readonly transactions: Model<Transaction>,
    private readonly accounts: WalletAccountsService,
    private readonly audit: AuditWriter,
    private readonly notifications: NotificationDelivery,
  ) {}

  // Request
  async request(actor: Actor, amount: number, reason: string, idempotencyKey: string, source = BusinessFundsSource.Deposit) {
    const withdrawal = source === BusinessFundsSource.Withdrawal;
    const kind = withdrawal ? 'withdrawal' : 'deposit';
    if (actor.role !== UserRole.BusinessOwner) throw new ForbiddenException();
    if (!Number.isSafeInteger(amount) || amount < 1 || !reason.trim() || reason.length > 1000) throw new ConflictException(`Invalid simulated ${kind} request`);
    const wallet = await this.accounts.getBusinessWallet(actor.id);
    const scope = { businessId: wallet.businessId, idempotencyKey };
    const replay = async () => {
      const existing = await this.deposits.findOne(scope).lean().exec();
      if (existing && (existing.amount !== amount || existing.reason !== reason.trim() || (existing.source === BusinessFundsSource.Withdrawal) !== withdrawal)) throw new ConflictException('Request key already used for a different request');
      return existing;
    };
    const existing = await replay();
    if (existing) return existing;
    if (withdrawal && amount > wallet.balance) throw new ConflictException('Your virtual business account has insufficient funds.');
    await this.deposits.init();
    try {
      return await this.connection.transaction(async session => {
        const [deposit] = await this.deposits.create([{ ...scope, ownerId: actor.id, walletId: wallet._id, amount, reason: reason.trim(), source }], { session });
        await this.audit.record({ actor, action: withdrawal ? AuditAction.WithdrawalRequested : AuditAction.DepositRequested, entityType: kind, entityId: deposit._id }, session);
        return deposit;
      });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        const winner = await replay();
        if (winner) return winner;
      }
      throw error;
    }
  }

  // Approval
  async decide(actor: Actor, id: Types.ObjectId, decision: DepositStatus.Approved | DepositStatus.Rejected, reason: string, source = BusinessFundsSource.Deposit) {
    const withdrawal = source === BusinessFundsSource.Withdrawal;
    const kind = withdrawal ? 'withdrawal' : 'deposit';
    if (actor.role !== UserRole.Admin) throw new ForbiddenException();
    if (![DepositStatus.Approved, DepositStatus.Rejected].includes(decision) || !reason.trim() || reason.length > 1000) throw new ConflictException(`Invalid ${kind} decision`);
    const result = await this.connection.transaction(async session => {
      const deposit = await this.deposits.findOne({ _id: id, source: sourceFilter(source) }).session(session).exec();
      if (!deposit) throw new NotFoundException(`${kind === 'deposit' ? 'Deposit' : 'Withdrawal'} request not found`);
      if (deposit.ownerId.equals(actor.id)) throw new ForbiddenException('Owners may not approve their own requests');
      if (deposit.status !== DepositStatus.Pending) {
        if (deposit.status !== decision || deposit.decisionReason !== reason.trim()) throw new ConflictException('Request already decided');
        return { deposit, notificationIds: [] };
      }
      if (decision === DepositStatus.Approved) {
        const business = await this.businesses.findOne({ _id: deposit.businessId, ownerId: deposit.ownerId,
          verificationStatus: VerificationStatus.Approved, deletedAt: null }).session(session).exec();
        if (!business) throw new ConflictException(`Business is no longer eligible for simulated ${kind}s`);
        const current = await this.wallets.findOne({ _id: deposit.walletId, businessId: business._id, accountType: WalletAccountType.Business }).session(session).exec();
        if (!current || !Number.isSafeInteger(current.balance) || current.balance < 0 || !Number.isSafeInteger(deposit.amount) || deposit.amount <= 0) {
          throw new ConflictException('Invalid stored balance or deposit amount');
        }
        // Balance
        const wallet = await this.wallets.findOneAndUpdate({ _id: deposit.walletId, businessId: business._id,
          accountType: WalletAccountType.Business, balance: withdrawal ? { $gte: deposit.amount, $lte: Number.MAX_SAFE_INTEGER } : { $gte: 0, $lte: Number.MAX_SAFE_INTEGER - deposit.amount } },
        { $inc: { balance: withdrawal ? -deposit.amount : deposit.amount } }, { session, returnDocument: 'after' }).exec();
        if (!wallet) throw new ConflictException(withdrawal ? 'Business account has insufficient available funds.' : 'Business balance limit exceeded or account unavailable');
        // Ledger
        const [entry] = await this.transactions.create([{ walletId: wallet._id, type: withdrawal ? TransactionType.BusinessWithdrawal : TransactionType.BusinessDeposit,
          amount: deposit.amount, balanceAfter: wallet.balance, reference: `${kind}:${deposit._id.toHexString()}` }], { session });
        deposit.transactionId = entry._id;
      }
      deposit.status = decision;
      deposit.decidedBy = actor.id;
      deposit.decidedAt = new Date();
      deposit.decisionReason = reason.trim();
      await deposit.save({ session });
      await this.audit.record({ actor, action: withdrawal
        ? (decision === DepositStatus.Approved ? AuditAction.WithdrawalApproved : AuditAction.WithdrawalRejected)
        : (decision === DepositStatus.Approved ? AuditAction.DepositApproved : AuditAction.DepositRejected),
        entityType: kind, entityId: deposit._id }, session);
      // Notification
      const notificationIds = await this.notifications.enqueue({
        recipientIds: [deposit.ownerId], type: withdrawal
          ? (decision === DepositStatus.Approved ? NotificationType.WithdrawalApproved : NotificationType.WithdrawalRejected)
          : (decision === DepositStatus.Approved ? NotificationType.DepositApproved : NotificationType.DepositRejected),
        title: `Simulated ${kind} ${decision}`,
        message: `Your simulated ${withdrawal ? 'withdrawal' : 'external funding'} request for ${deposit.amount} virtual taka was ${decision}.`,
        link: '/business/wallet', entityType: kind, entityId: deposit._id,
      }, session);
      return { deposit, notificationIds };
    });
    await this.notifications.deliver(result.notificationIds);
    return result.deposit;
  }

  // History
  list(actor: Actor, page: number, status?: DepositStatus, source = BusinessFundsSource.Deposit) {
    if (![UserRole.Admin, UserRole.BusinessOwner].includes(actor.role)) throw new ForbiddenException();
    return this.deposits.aggregate([
      { $match: { source: sourceFilter(source), ...(actor.role === UserRole.BusinessOwner ? { ownerId: actor.id } : {}), ...(status ? { status } : {}) } },
      { $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * 25 }, { $limit: 26 },
      { $lookup: { from: this.businesses.collection.name, localField: 'businessId', foreignField: '_id', as: 'business' } },
      { $set: { businessName: { $first: '$business.officialName' } } }, { $unset: ['business', 'idempotencyKey'] },
    ]).exec().then(rows => ({ items: rows.slice(0, 25), hasNext: rows.length > 25, page }));
  }
}
