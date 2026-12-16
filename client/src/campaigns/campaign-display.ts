import { useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import type { CampaignStatus } from '../api/types';

export const campaignStatusLabels: Record<CampaignStatus, string> = {
  draft: 'Draft',
  pending_review: 'Pending review',
  rejected: 'Rejected',
  approved: 'Approved',
  active: 'Active',
  funded: 'Funded',
  expired: 'Expired',
  closed: 'Closed',
};

export const isDraftEditable = (status: CampaignStatus) => status === 'draft' || status === 'rejected';

export const isApprovedEditWindow = (campaign: {
  status: CampaignStatus; firstInvestmentAt?: string; endsAt?: string; remainingUnits: number; totalUnits: number;
}) => campaign.status === 'active' && !!campaign.endsAt && !campaign.firstInvestmentAt && campaign.remainingUnits === campaign.totalUnits;

const campaignDate = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });

export function formatCampaignDate(date: string) {
  return campaignDate.format(new Date(date));
}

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
