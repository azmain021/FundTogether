import { apiRequest } from './client';

export type RepaymentAgreement = {
  annualReturnRateBps: number;
  investmentDurationMonths: number;
  repaymentFrequencyMonths: number;
  principalRepaymentType: 'at_maturity';
};

export type RepaymentInstallment = {
  installmentNumber: number;
  monthsAfterSettlement: number;
  returnAmount: number;
  principalAmount: number;
  totalAmount: number;
  dueDate?: string;
  actualReceived?: number;
  fundedAt?: string;
  reservedAmount?: number;
  paidAt?: string;
  paymentStatus?: string;
};

export type RepaymentPreview = {
  principal: number;
  totalReturn: number;
  totalObligation: number;
  installments: RepaymentInstallment[];
};

export type CampaignRepaymentSchedule = RepaymentPreview & { maturityAt: string; investmentCount: number };
export type InvestmentRepaymentSchedule = RepaymentPreview & { status: 'awaiting_settlement' | 'scheduled' | 'cancelled'; maturityAt?: string; actualReceived?: number };

export const previewRepayment = (principal: number, agreement: RepaymentAgreement, signal?: AbortSignal) =>
  apiRequest<RepaymentPreview>('/campaigns/repayment-preview', { method: 'POST', body: { principal, agreement }, signal });
