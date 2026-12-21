import { apiRequest } from './client';

export type WalletTransaction = {
  _id: string;
  type: 'starter_credit' | 'investment_debit' | 'transfer_debit' | 'transfer_credit' | 'repayment_credit' | 'fixture_income' | 'business_deposit' | 'business_withdrawal';
  amount: number;
  balanceAfter: number;
  createdAt: string;
  investmentId?: string;
  transferId?: string;
  reference?: string;
};

export type WalletSummary = {
  balance: number;
  transactions: WalletTransaction[];
};

export type WalletLedger = {
  page: number;
  pageSize: number;
  hasNext: boolean;
  transactions: WalletTransaction[];
};

export function getWallet(signal?: AbortSignal, business = false) {
  return apiRequest<WalletSummary>(business ? '/business/wallet/me' : '/wallet/me', { signal });
}

export function getWalletLedger(page: number, signal?: AbortSignal, business = false) {
  return apiRequest<WalletLedger>(`${business ? '/business/wallet' : '/wallet'}/me/ledger?page=${page}`, { signal });
}

export function getTransactions(page: number, type?: WalletTransaction['type'] | '', signal?: AbortSignal) {
  const params = new URLSearchParams({ page: String(page) });
  if (type) params.set('type', type);
  return apiRequest<WalletLedger>(`/transactions/me?${params.toString()}`, { signal });
}
