import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus, InvestmentStatus } from '../common/enums';
import type { Campaign } from '../campaigns/schemas/campaign.schema';
import { Investment } from '../investments/schemas/investment.schema';
import { agreementSnapshot, calculateRepayment, repaymentDueDate, sameAgreement, validRepaymentAgreement } from './repayment-calculator';
import { CampaignRepaymentSchedule, RepaymentSchedule } from './schemas/repayment-schedule.schema';
import { RepaymentCredit, RepaymentPayment } from './schemas/repayment-payment.schema';

// Repayment
@Injectable()
export class RepaymentScheduleService {
  constructor(
    @InjectModel(RepaymentSchedule.name) private readonly schedules: Model<RepaymentSchedule>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    @InjectModel(RepaymentCredit.name) private readonly credits: Model<RepaymentCredit>,
    @InjectModel(RepaymentPayment.name) private readonly payments: Model<RepaymentPayment>,
  ) {}

  prepare() {
    return this.schedules.init();
  }

  // Schedule
  async ensureInvestmentSchedule(investment: Investment & { _id: Types.ObjectId }, campaign: Campaign, session: ClientSession) {
    if (!session.inTransaction()) throw new Error('Repayment schedule generation requires an active transaction');
    if (!validRepaymentAgreement(investment.repaymentAgreement) || !validRepaymentAgreement(campaign.repaymentAgreement) ||
      !sameAgreement(investment.repaymentAgreement, campaign.repaymentAgreement)) throw new ConflictException('Investment repayment agreement is invalid');
    const agreement = agreementSnapshot(investment.repaymentAgreement);
    const amounts = calculateRepayment(investment.totalCost, agreement);
    const existing = await this.schedules.findOne({ investmentId: investment._id }).session(session).lean().exec();
    if (existing) {
      if (!existing.campaignId.equals(investment.campaignId) || !existing.investorId.equals(investment.investorId) ||
        !existing.businessId.equals(campaign.businessId) || !sameAgreement(existing.agreement, agreement) || existing.principal !== amounts.principal ||
        existing.totalReturn !== amounts.totalReturn || existing.totalObligation !== amounts.totalObligation ||
        existing.installments.length !== amounts.installments.length || existing.installments.some((row, index) => {
          const expected = amounts.installments[index];
          return row.installmentNumber !== expected.installmentNumber || row.monthsAfterSettlement !== expected.monthsAfterSettlement ||
            row.returnAmount !== expected.returnAmount || row.principalAmount !== expected.principalAmount || row.totalAmount !== expected.totalAmount;
        })) throw new ConflictException('Existing repayment schedule does not match its investment');
      return existing;
    }
    if (campaign.status !== CampaignStatus.Active || campaign.settlementStatus !== CampaignSettlementStatus.Escrow ||
      !campaign.repaymentAgreementApprovedAt || investment.financialModel !== CampaignFinancialModel.Repayment || investment.status !== InvestmentStatus.Confirmed) {
      throw new ConflictException('Only new escrow-backed investments may create repayment obligations');
    }
    const [created] = await this.schedules.create([{
      investmentId: investment._id, campaignId: investment.campaignId, investorId: investment.investorId,
      businessId: campaign.businessId, agreement, ...amounts,
    }], { session });
    return created;
  }

  // Activation
  async activateCampaign(campaign: Campaign & { _id: Types.ObjectId }, settledAt: Date, session: ClientSession): Promise<CampaignRepaymentSchedule> {
    if (!session.inTransaction()) throw new Error('Repayment activation requires an active transaction');
    if (!validRepaymentAgreement(campaign.repaymentAgreement) || !campaign.repaymentAgreementApprovedAt) {
      throw new ConflictException('An approved repayment agreement is required for settlement');
    }
    const agreement = agreementSnapshot(campaign.repaymentAgreement);
    const periods = agreement.investmentDurationMonths / agreement.repaymentFrequencyMonths;
    const investmentFilter = { campaignId: campaign._id, status: InvestmentStatus.Confirmed };
    const investmentCount = await this.investments.countDocuments(investmentFilter).session(session).exec();
    const scheduleCount = await this.schedules.countDocuments({ campaignId: campaign._id }).session(session).exec();
    const sameTerms = Object.fromEntries(Object.entries(agreement).map(([field, value]) => [`repaymentAgreement.${field}`, value]));
    const scheduleTerms = Object.fromEntries(Object.entries(agreement).map(([field, value]) => [`schedule.agreement.${field}`, value]));
    const [coverage] = await this.investments.aggregate<{ count: number; principal: number; units: number }>([
      { $match: { ...investmentFilter, financialModel: CampaignFinancialModel.Repayment, ...sameTerms } },
      { $lookup: { from: this.schedules.collection.name, localField: '_id', foreignField: 'investmentId', as: 'schedule' } },
      { $unwind: '$schedule' },
      { $match: { ...scheduleTerms, 'schedule.businessId': campaign.businessId, $expr: { $and: [
        { $eq: ['$schedule.campaignId', '$campaignId'] }, { $eq: ['$schedule.investorId', '$investorId'] },
        { $eq: ['$schedule.principal', '$totalCost'] }, { $eq: [{ $size: '$schedule.installments' }, periods] },
      ] } } },
      { $group: { _id: null, count: { $sum: 1 }, principal: { $sum: '$totalCost' }, units: { $sum: '$units' } } },
    ]).session(session).exec();
    if (!coverage || coverage.count !== investmentCount || scheduleCount !== investmentCount ||
      coverage.principal !== campaign.fundingTarget || coverage.units !== campaign.totalUnits) {
      throw new ConflictException('Repayment schedules do not cover all confirmed campaign investments');
    }
    const totals = await this.schedules.aggregate<{ _id: number; count: number; returnAmount: number; principalAmount: number; totalAmount: number }>([
      { $match: { campaignId: campaign._id } }, { $unwind: '$installments' },
      { $group: { _id: '$installments.installmentNumber', count: { $sum: 1 }, returnAmount: { $sum: '$installments.returnAmount' },
        principalAmount: { $sum: '$installments.principalAmount' }, totalAmount: { $sum: '$installments.totalAmount' } } },
      { $sort: { _id: 1 } },
    ]).session(session).exec();
    if (totals.length !== periods || totals.some((row, index) => row._id !== index + 1 || row.count !== investmentCount ||
      !Number.isSafeInteger(row.totalAmount) || !Number.isSafeInteger(row.returnAmount) || row.returnAmount < 0 ||
      row.principalAmount !== (index === periods - 1 ? campaign.fundingTarget : 0) || row.totalAmount !== row.returnAmount + row.principalAmount)) {
      throw new ConflictException('Repayment installment totals do not reconcile');
    }
    const installments = totals.map(row => {
      const monthsAfterSettlement = row._id * agreement.repaymentFrequencyMonths;
      return { installmentNumber: row._id, monthsAfterSettlement, dueDate: repaymentDueDate(settledAt, monthsAfterSettlement),
        principalAmount: row.principalAmount, returnAmount: row.returnAmount, totalAmount: row.totalAmount };
    });
    const totalReturn = installments.reduce((sum, row) => sum + row.returnAmount, 0);
    const totalObligation = campaign.fundingTarget + totalReturn;
    if (!Number.isSafeInteger(totalObligation)) throw new ConflictException('Total repayment obligation exceeds the supported limit');
    return { maturityAt: installments[installments.length - 1].dueDate, investmentCount, principal: campaign.fundingTarget,
      totalReturn, totalObligation, installments };
  }

  async readInvestmentSchedule(investment: Investment & { _id: Types.ObjectId }, campaign: Pick<Campaign, 'settlementStatus' | 'repaymentSchedule'> | null) {
    const schedule = await this.schedules.findOne({ investmentId: investment._id, investorId: investment.investorId }).lean().exec();
    if (!schedule) return null;
    const dates = campaign?.settlementStatus === CampaignSettlementStatus.Settled ? campaign.repaymentSchedule?.installments : undefined;
    const refunded = investment.status === InvestmentStatus.Refunded;
    const [credits, payments] = await Promise.all([
      this.credits.find({ investmentId: investment._id }).lean().exec(),
      this.payments.find({ campaignId: investment.campaignId }).lean().exec(),
    ]);
    return {
      status: refunded ? 'cancelled' : dates ? 'scheduled' : 'awaiting_settlement',
      principal: schedule.principal, totalReturn: schedule.totalReturn, totalObligation: schedule.totalObligation,
      maturityAt: dates ? campaign?.repaymentSchedule?.maturityAt : undefined,
      actualReceived: credits.reduce((sum, credit) => sum + credit.amount, 0),
      installments: schedule.installments.map(row => {
        const credit = credits.find(item => item.installmentNumber === row.installmentNumber);
        const payment = payments.find(item => item.installmentNumber === row.installmentNumber);
        const dueDate = dates?.[row.installmentNumber - 1]?.dueDate;
        return { installmentNumber: row.installmentNumber, monthsAfterSettlement: row.monthsAfterSettlement,
        returnAmount: row.returnAmount, principalAmount: row.principalAmount, totalAmount: row.totalAmount,
        dueDate, actualReceived: credit?.amount ?? 0, paidAt: credit?.paidAt,
        fundedAt: payment?.fundedAt, reservedAmount: payment?.fundedAt && !credit ? row.totalAmount : 0,
        paymentStatus: refunded ? 'cancelled' : credit ? 'paid' : payment?.fundedAt ? 'processing' :
          payment?.defaultedAt ? 'defaulted' : payment?.overdueAt ? 'overdue' : dueDate && dueDate <= new Date() ? 'due' : 'scheduled' };
      }),
    };
  }
}
