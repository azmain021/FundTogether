import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { Business } from '../businesses/schemas/business.schema';
import { AuditAction, NotificationType, TransactionType, UserRole, VerificationStatus, WalletAccountType } from '../common/enums';
import { NotificationDelivery } from '../notifications/notification-delivery.service';
import { BusinessDeposit, DepositStatus } from './schemas/business-deposit.schema';
import { Transaction } from './schemas/transaction.schema';
import { Wallet } from './schemas/wallet.schema';
import { WalletAccountsService } from './wallet-accounts.service';

type Actor = { id: Types.ObjectId; role: UserRole };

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

  async request(actor: Actor, amount: number, reason: string, idempotencyKey: string) {
    if (actor.role !== UserRole.BusinessOwner) throw new ForbiddenException();
    if (!Number.isSafeInteger(amount) || amount < 1 || !reason.trim() || reason.length > 1000) throw new ConflictException('Invalid simulated deposit request');
    const wallet = await this.accounts.getBusinessWallet(actor.id);
    const scope = { businessId: wallet.businessId, idempotencyKey };
    const replay = async () => {
      const existing = await this.deposits.findOne(scope).lean().exec();
      if (existing && (existing.amount !== amount || existing.reason !== reason.trim())) throw new ConflictException('Deposit key already used for a different request');
      return existing;
    };
    const existing = await replay();
    if (existing) return existing;
    await this.deposits.init();
    try {
      return await this.connection.transaction(async session => {
        const [deposit] = await this.deposits.create([{ ...scope, ownerId: actor.id, walletId: wallet._id, amount, reason: reason.trim() }], { session });
        await this.audit.record({ actor, action: AuditAction.DepositRequested, entityType: 'deposit', entityId: deposit._id }, session);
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

  async decide(actor: Actor, id: Types.ObjectId, decision: DepositStatus.Approved | DepositStatus.Rejected, reason: string) {
    if (actor.role !== UserRole.Admin) throw new ForbiddenException();
    if (![DepositStatus.Approved, DepositStatus.Rejected].includes(decision) || !reason.trim() || reason.length > 1000) throw new ConflictException('Invalid deposit decision');
    const result = await this.connection.transaction(async session => {
      const deposit = await this.deposits.findById(id).session(session).exec();
      if (!deposit) throw new NotFoundException('Deposit request not found');
      if (deposit.ownerId.equals(actor.id)) throw new ForbiddenException('Owners may not approve their own deposits');
      if (deposit.status !== DepositStatus.Pending) {
        if (deposit.status !== decision || deposit.decisionReason !== reason.trim()) throw new ConflictException('Deposit already decided');
        return { deposit, notificationIds: [] };
      }
      if (decision === DepositStatus.Approved) {
        const business = await this.businesses.findOne({ _id: deposit.businessId, ownerId: deposit.ownerId,
          verificationStatus: VerificationStatus.Approved, deletedAt: null }).session(session).exec();
        if (!business) throw new ConflictException('Business is no longer eligible for simulated deposits');
        const current = await this.wallets.findOne({ _id: deposit.walletId, businessId: business._id, accountType: WalletAccountType.Business }).session(session).exec();
        if (!current || !Number.isSafeInteger(current.balance) || current.balance < 0 || !Number.isSafeInteger(deposit.amount) || deposit.amount <= 0) {
          throw new ConflictException('Invalid stored balance or deposit amount');
        }
        const wallet = await this.wallets.findOneAndUpdate({ _id: deposit.walletId, businessId: business._id,
          accountType: WalletAccountType.Business, balance: { $gte: 0, $lte: Number.MAX_SAFE_INTEGER - deposit.amount } },
        { $inc: { balance: deposit.amount } }, { session, returnDocument: 'after' }).exec();
        if (!wallet) throw new ConflictException('Business balance limit exceeded or account unavailable');
        const [entry] = await this.transactions.create([{ walletId: wallet._id, type: TransactionType.BusinessDeposit,
          amount: deposit.amount, balanceAfter: wallet.balance, reference: `deposit:${deposit._id.toHexString()}` }], { session });
        deposit.transactionId = entry._id;
      }
      deposit.status = decision;
      deposit.decidedBy = actor.id;
      deposit.decidedAt = new Date();
      deposit.decisionReason = reason.trim();
      await deposit.save({ session });
      await this.audit.record({ actor, action: decision === DepositStatus.Approved ? AuditAction.DepositApproved : AuditAction.DepositRejected,
        entityType: 'deposit', entityId: deposit._id }, session);
      const notificationIds = await this.notifications.enqueue({
        recipientIds: [deposit.ownerId], type: decision === DepositStatus.Approved ? NotificationType.DepositApproved : NotificationType.DepositRejected,
        title: decision === DepositStatus.Approved ? 'Simulated deposit approved' : 'Simulated deposit rejected',
        message: `Your simulated external funding request for ${deposit.amount} virtual taka was ${decision}.`,
        link: '/business/wallet', entityType: 'deposit', entityId: deposit._id,
      }, session);
      return { deposit, notificationIds };
    });
    await this.notifications.deliver(result.notificationIds);
    return result.deposit;
  }

  list(actor: Actor, page: number, status?: DepositStatus) {
    if (![UserRole.Admin, UserRole.BusinessOwner].includes(actor.role)) throw new ForbiddenException();
    return this.deposits.aggregate([
      { $match: { ...(actor.role === UserRole.BusinessOwner ? { ownerId: actor.id } : {}), ...(status ? { status } : {}) } },
      { $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * 25 }, { $limit: 26 },
      { $lookup: { from: this.businesses.collection.name, localField: 'businessId', foreignField: '_id', as: 'business' } },
      { $set: { businessName: { $first: '$business.officialName' } } }, { $unset: ['business', 'idempotencyKey'] },
    ]).exec().then(rows => ({ items: rows.slice(0, 25), hasNext: rows.length > 25, page }));
  }
}
