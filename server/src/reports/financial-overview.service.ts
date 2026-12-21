/* oxlint-disable unicorn/no-thenable -- MongoDB aggregation $switch branches require a then expression. */
import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types, type ClientSession, type PipelineStage } from 'mongoose';
import { Campaign } from '../campaigns/schemas/campaign.schema';
import { Investment } from '../investments/schemas/investment.schema';
import { CampaignFinancialModel, CampaignSettlementStatus, InvestmentStatus, UserRole, WalletAccountType } from '../common/enums';
import { RepaymentSchedule } from '../repayments/schemas/repayment-schedule.schema';
import { RepaymentCredit, RepaymentPayment } from '../repayments/schemas/repayment-payment.schema';
import { Wallet } from '../wallets/schemas/wallet.schema';
import { Transaction } from '../wallets/schemas/transaction.schema';
import { BusinessDeposit, BusinessFundsSource, DepositStatus } from '../wallets/schemas/business-deposit.schema';
import { dateFilter, type ReportRange } from './report-calculations';

type Scope = { id: Types.ObjectId; role: UserRole };
const decimal = (field: string) => ({ $toDecimal: { $ifNull: [field, 0] } });
const sum = (field: string) => ({ $sum: decimal(field) });
const zero = { principal: '0', expectedReturns: '0', recoveredPrincipal: '0', actualReturns: '0', outstandingPrincipal: '0',
  outstandingReturns: '0', overdueAmount: '0', upcomingAmount: '0', paidInstallments: 0, overdueInstallments: 0 };

// Financials
@Injectable()
export class FinancialOverviewService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    @InjectModel(RepaymentSchedule.name) private readonly schedules: Model<RepaymentSchedule>,
    @InjectModel(RepaymentPayment.name) private readonly payments: Model<RepaymentPayment>,
    @InjectModel(RepaymentCredit.name) private readonly credits: Model<RepaymentCredit>,
    @InjectModel(Wallet.name) private readonly wallets: Model<Wallet>,
    @InjectModel(Transaction.name) private readonly transactions: Model<Transaction>,
    @InjectModel(BusinessDeposit.name) private readonly deposits: Model<BusinessDeposit>,
  ) {}

  private rows(scope?: Scope): PipelineStage[] {
    return [
      { $match: scope?.role === UserRole.Investor ? { investorId: scope.id } : {} },
      { $lookup: { from: this.campaigns.collection.name, localField: 'campaignId', foreignField: '_id', as: 'campaign' } },
      { $unwind: '$campaign' },
      { $match: { 'campaign.settlementStatus': CampaignSettlementStatus.Settled,
        ...(scope?.role === UserRole.BusinessOwner ? { 'campaign.ownerId': scope.id } : {}) } },
      { $unwind: '$installments' },
      { $set: { dated: { $arrayElemAt: ['$campaign.repaymentSchedule.installments', { $subtract: ['$installments.installmentNumber', 1] }] } } },
      { $lookup: { from: this.credits.collection.name, let: { investment: '$investmentId', number: '$installments.installmentNumber' },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$investmentId', '$$investment'] }, { $eq: ['$installmentNumber', '$$number'] }] } } }], as: 'credit' } },
      { $lookup: { from: this.payments.collection.name, let: { campaign: '$campaignId', number: '$installments.installmentNumber' },
        pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$campaignId', '$$campaign'] }, { $eq: ['$installmentNumber', '$$number'] }] } } }], as: 'payment' } },
      { $set: { credit: { $first: '$credit' }, payment: { $first: '$payment' } } },
      { $project: { campaignId: 1, title: '$campaign.title', investmentId: 1, installmentNumber: '$installments.installmentNumber',
        annualReturnRateBps: '$agreement.annualReturnRateBps', dueAt: '$dated.dueDate', maturityAt: '$campaign.repaymentSchedule.maturityAt',
        principal: '$installments.principalAmount', returns: '$installments.returnAmount', total: '$installments.totalAmount',
        paidAt: '$credit.paidAt', paidPrincipal: { $cond: [{ $ifNull: ['$credit.paidAt', false] }, '$installments.principalAmount', 0] },
        paidReturns: { $cond: [{ $ifNull: ['$credit.paidAt', false] }, '$installments.returnAmount', 0] },
        paymentId: '$payment._id', defaultReason: '$payment.defaultReason',
        status: { $switch: { branches: [
          { case: { $ifNull: ['$credit.paidAt', false] }, then: 'paid' },
          { case: { $ifNull: ['$payment.fundedAt', false] }, then: 'processing' },
          { case: { $ifNull: ['$payment.defaultedAt', false] }, then: 'defaulted' },
          { case: { $ifNull: ['$payment.overdueAt', false] }, then: 'overdue' },
          { case: { $lte: ['$dated.dueDate', '$$NOW'] }, then: 'due' },
        ], default: 'scheduled' } },
      } },
    ];
  }

  async overview(scope: Scope, page: number, status?: string) {
    return this.connection.transaction(async session => {
      const investor = scope.role === UserRole.Investor;
      const scopeFilter = scope.role === UserRole.BusinessOwner ? { ownerId: scope.id } : {};
      const groupRows: PipelineStage[] = investor ? [] : [
        { $group: { _id: { campaignId: '$campaignId', installmentNumber: '$installmentNumber' }, campaignId: { $first: '$campaignId' },
          title: { $first: '$title' }, installmentNumber: { $first: '$installmentNumber' }, annualReturnRateBps: { $first: '$annualReturnRateBps' },
          dueAt: { $first: '$dueAt' }, maturityAt: { $first: '$maturityAt' }, principal: sum('$principal'), returns: sum('$returns'),
          total: sum('$total'), paidPrincipal: sum('$paidPrincipal'), paidReturns: sum('$paidReturns'), statuses: { $addToSet: '$status' },
          paymentId: { $first: '$paymentId' }, defaultReason: { $first: '$defaultReason' },
        } },
        { $set: { status: { $switch: { branches: [
          { case: { $in: ['processing', '$statuses'] }, then: 'processing' },
          { case: { $in: ['defaulted', '$statuses'] }, then: 'defaulted' },
          { case: { $in: ['overdue', '$statuses'] }, then: 'overdue' },
          { case: { $in: ['due', '$statuses'] }, then: 'due' },
          { case: { $in: ['scheduled', '$statuses'] }, then: 'scheduled' },
        ], default: 'paid' } } } },
      ];
      const [result] = await this.schedules.aggregate([
        ...this.rows(scope), ...groupRows,
        { $facet: {
          summary: [{ $group: { _id: null, principal: sum('$principal'), expectedReturns: sum('$returns'), recoveredPrincipal: sum('$paidPrincipal'), actualReturns: sum('$paidReturns'),
            outstandingPrincipal: { $sum: { $subtract: [decimal('$principal'), decimal('$paidPrincipal')] } },
            outstandingReturns: { $sum: { $subtract: [decimal('$returns'), decimal('$paidReturns')] } },
            overdueAmount: { $sum: { $cond: [{ $in: ['$status', ['overdue', 'defaulted']] }, { $subtract: [decimal('$total'), { $add: [decimal('$paidPrincipal'), decimal('$paidReturns')] }] }, 0] } },
            upcomingAmount: { $sum: { $cond: [{ $in: ['$status', ['scheduled', 'due']] }, decimal('$total'), 0] } },
            paidInstallments: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
            overdueInstallments: { $sum: { $cond: [{ $in: ['$status', ['overdue', 'defaulted']] }, 1, 0] } },
          } }, { $project: { _id: 0, principal: { $toString: '$principal' }, expectedReturns: { $toString: '$expectedReturns' },
            recoveredPrincipal: { $toString: '$recoveredPrincipal' }, actualReturns: { $toString: '$actualReturns' },
            outstandingPrincipal: { $toString: '$outstandingPrincipal' }, outstandingReturns: { $toString: '$outstandingReturns' },
            overdueAmount: { $toString: '$overdueAmount' }, upcomingAmount: { $toString: '$upcomingAmount' }, paidInstallments: 1, overdueInstallments: 1 } }],
          rows: [...(status ? [{ $match: { status } }] : []), { $sort: { dueAt: 1, campaignId: 1, investmentId: 1 } },
            { $skip: (page - 1) * 25 }, { $limit: 26 },
            { $set: { principal: { $toString: '$principal' }, returns: { $toString: '$returns' }, total: { $toString: '$total' },
              paidPrincipal: { $toString: '$paidPrincipal' }, paidReturns: { $toString: '$paidReturns' } } }],
        } },
      ]).session(session).exec();
      const campaignRows = investor ? [] : await this.campaigns.find({ ...scopeFilter, financialModel: CampaignFinancialModel.Repayment,
        settlementStatus: { $exists: true } }).select('title status settlementStatus settledAmount refundedAmount repaymentPaidInstallments repaymentsCompletedAt nextRepaymentAt').sort({ updatedAt: -1 }).limit(25).session(session).lean().exec();
      const balance = scope.role === UserRole.BusinessOwner
        ? (await this.wallets.aggregate([{ $match: { accountType: WalletAccountType.Business } },
          { $lookup: { from: 'businesses', localField: 'businessId', foreignField: '_id', as: 'business' } },
          { $match: { 'business.ownerId': scope.id } }, { $group: { _id: null, balance: sum('$balance') } },
          { $project: { balance: { $toString: '$balance' } } }]).session(session).exec())[0]?.balance ?? '0' : undefined;
      const activity = investor ? undefined : await this.activity({ from: undefined, to: undefined }, session, scopeFilter);
      return { summary: result?.summary[0] ?? zero, rows: result?.rows.slice(0, 25) ?? [], hasNext: (result?.rows.length ?? 0) > 25, page,
        balance, activity, campaigns: campaignRows };
    }, { readConcern: { level: 'snapshot' } });
  }

  async activity(range: ReportRange, session: ClientSession, scope: { ownerId?: Types.ObjectId } = {}) {
    const campaignAmounts = async (field: 'settledAmount', date: string) => {
      const [row] = await this.campaigns.aggregate([{ $match: { ...scope, ...dateFilter(date, range) } },
        { $group: { _id: null, amount: sum(`$${field}`) } }, { $project: { amount: { $toString: '$amount' } } }]).session(session).exec();
      return row?.amount ?? '0';
    };
    const [refund] = await this.investments.aggregate([{ $match: { status: InvestmentStatus.Refunded, ...dateFilter('refundedAt', range) } },
      { $lookup: { from: this.campaigns.collection.name, localField: 'campaignId', foreignField: '_id', as: 'campaign' } },
      { $match: scope.ownerId ? { 'campaign.ownerId': scope.ownerId } : {} },
      { $group: { _id: null, amount: sum('$totalCost') } }, { $project: { amount: { $toString: '$amount' } } }]).session(session).exec();
    const [paid] = await this.credits.aggregate([
      { $match: dateFilter('paidAt', range) },
      { $lookup: { from: this.schedules.collection.name, localField: 'investmentId', foreignField: 'investmentId', as: 'schedule' } },
      { $unwind: '$schedule' },
      ...(scope.ownerId ? [
        { $lookup: { from: this.campaigns.collection.name, localField: 'schedule.campaignId', foreignField: '_id', as: 'campaign' } },
        { $match: { 'campaign.ownerId': scope.ownerId } },
      ] : []),
      { $set: { row: { $arrayElemAt: ['$schedule.installments', { $subtract: ['$installmentNumber', 1] }] } } },
      { $group: { _id: null, recoveredPrincipal: sum('$row.principalAmount'), actualReturns: sum('$row.returnAmount') } },
      { $project: { recoveredPrincipal: { $toString: '$recoveredPrincipal' }, actualReturns: { $toString: '$actualReturns' } } },
    ]).session(session).exec();
    const [deposit] = await this.deposits.aggregate([{ $match: { ...scope, source: { $ne: BusinessFundsSource.Withdrawal }, status: DepositStatus.Approved, ...dateFilter('decidedAt', range) } },
      { $group: { _id: null, amount: sum('$amount') } }, { $project: { amount: { $toString: '$amount' } } }]).session(session).exec();
    return { settledFunding: await campaignAmounts('settledAmount', 'settledAt'), refundedPrincipal: refund?.amount ?? '0',
      recoveredPrincipal: paid?.recoveredPrincipal ?? '0', actualReturns: paid?.actualReturns ?? '0', approvedDeposits: deposit?.amount ?? '0' };
  }

  async ledger(page: number) {
    const rows = await this.transactions.find().select('walletId type amount balanceAfter reference createdAt transferId investmentId')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(26).lean().exec();
    return { items: rows.slice(0, 25), hasNext: rows.length > 25, page };
  }
}
