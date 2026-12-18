import { useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import type { CampaignRevision, CampaignStatus } from '../api/types';
import { formatTaka } from '../wallet/format-taka';

type SnapshotField = keyof CampaignRevision['snapshot'];

export const revisionFieldLabels: Record<SnapshotField, string> = {
  title: 'Campaign title',
  description: 'Description',
  purpose: 'Funding purpose',
  useOfFunds: 'Use of funds',
  fundingTarget: 'Virtual funding target',
  unitPrice: 'Virtual unit price',
  durationDays: 'Fundraising duration',
  'repaymentAgreement.annualReturnRateBps': 'Annual simple return',
  'repaymentAgreement.investmentDurationMonths': 'Investment duration',
  'repaymentAgreement.repaymentFrequencyMonths': 'Repayment frequency',
  'repaymentAgreement.principalRepaymentType': 'Principal repayment',
  totalUnits: 'Total units',
  remainingUnits: 'Remaining units',
};

const dateTime = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });

export function formatCampaignDate(date: string) {
  return dateTime.format(new Date(date));
}

export function formatRevisionValue(field: SnapshotField, value: string | number | null) {
  if (value === null) return 'Unavailable';
  if (typeof value === 'string') return field === 'repaymentAgreement.principalRepaymentType' && value === 'at_maturity' ? 'At maturity' : value;
  if (field === 'fundingTarget' || field === 'unitPrice') return formatTaka(value);
  if (field === 'durationDays') return `${value} days`;
  if (field === 'repaymentAgreement.annualReturnRateBps') return `${(value / 100).toFixed(2)}%`;
  if (field === 'repaymentAgreement.investmentDurationMonths' || field === 'repaymentAgreement.repaymentFrequencyMonths') return `${value} months`;
  return value.toLocaleString('en-BD');
}

export const campaignStatusLabels: Record<CampaignStatus, string> = {
  draft: 'Draft',
  pending_review: 'Pending review',
  rejected: 'Rejected',
  approved: 'Approved',
  active: 'Active',
  funded: 'Funded',
  expired: 'Expired',
  cancelled: 'Cancelled',
  closed: 'Closed',
};

export const isDraftEditable = (status: CampaignStatus) => status === 'draft' || status === 'rejected';

export const isApprovedEditWindow = (campaign: {
  status: CampaignStatus; firstInvestmentAt?: string; endsAt?: string; remainingUnits: number; totalUnits: number;
}) => campaign.status === 'active' && !!campaign.endsAt && !campaign.firstInvestmentAt && campaign.remainingUnits === campaign.totalUnits;

export function fundingPercent(total: number, remaining: number) {
  if (total <= 0) return 0;
  if (remaining === 0) return 100;
  return Math.max(0, Math.min(99.99, Math.round((total - remaining) / total * 10000) / 100));
}

export function useSecondsUntil(deadline?: string) {
  const end = deadline ? Date.parse(deadline) : NaN;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!Number.isFinite(end) || end <= now) return;
    const delay = Math.min(end - now, end - now > 60_000 ? 30_000 : 1_000);
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [end, now]);

  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 1000)) : undefined;
}

export function campaignErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.details.length) return error.details.join(' ');
  return error instanceof Error ? error.message : 'Could not load or save the campaign.';
}
