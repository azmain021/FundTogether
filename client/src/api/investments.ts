import { apiRequest, API_BASE_URL } from './client';
import type { InvestmentRepaymentSchedule, RepaymentAgreement } from './repayments';

export type InvestmentReceipt = {
  investment: {
    _id: string;
    campaignId: string;
    units: number;
    unitPriceAtPurchase: number;
    totalCost: number;
    createdAt: string;
    status: 'confirmed' | 'refunded' | 'fully_repaid';
    repaymentAgreement?: RepaymentAgreement;
  };
  receiptNumber: string;
  walletBalance: number;
  campaignRemainingUnits: number;
};

export type InvestmentHistoryItem = {
  _id: string;
  receiptNumber: string;
  units: number;
  unitPriceAtPurchase: number;
  totalCost: number;
  createdAt: string;
  status: 'confirmed' | 'refunded' | 'fully_repaid';
  financialModel?: 'legacy' | 'repayment';
  settlementStatus?: 'escrow' | 'settled' | 'refund_pending' | 'refunded';
  refundedAt?: string;
  campaign: { _id: string; title: string } | null;
};

export type InvestmentHistory = {
  items: InvestmentHistoryItem[];
  page: number;
  pageSize: number;
  total: number;
  hasNext: boolean;
};

export type InvestmentReceiptDetails = Omit<InvestmentHistoryItem, 'campaign'> & {
  campaign: { _id: string; title: string };
  balanceAfter: number;
  simulated: boolean;
  refundTransferId?: string;
  repaymentAgreement?: RepaymentAgreement;
  repaymentSchedule?: InvestmentRepaymentSchedule | null;
};

export type InvestmentHistoryFilters = { from?: string; to?: string; campaignId?: string; page?: number };

function queryString(filters: InvestmentHistoryFilters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params.toString();
}

export const listInvestments = (filters: InvestmentHistoryFilters, signal?: AbortSignal) =>
  apiRequest<InvestmentHistory>(`/investments/me?${queryString(filters)}`, { signal });

export const getInvestmentReceipt = (id: string, signal?: AbortSignal) =>
  apiRequest<InvestmentReceiptDetails>(`/investments/${encodeURIComponent(id)}/receipt`, { signal });

export const investmentStatementUrl = (filters: InvestmentHistoryFilters) =>
  `${API_BASE_URL}/investments/me/statement.csv?${queryString(filters)}`;

export function purchaseInvestment(
  campaignId: string, units: number, idempotencyKey: string, signal?: AbortSignal,
) {
  return apiRequest<InvestmentReceipt>('/investments', {
    method: 'POST',
    body: { campaignId, units, idempotencyKey },
    signal,
  });
}
