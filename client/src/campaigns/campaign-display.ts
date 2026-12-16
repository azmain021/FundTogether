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
  durationDays: 'Duration',
  totalUnits: 'Total units',
  remainingUnits: 'Remaining units',
};

const dateTime = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });

export function formatCampaignDate(date: string) {
  return dateTime.format(new Date(date));
}

export function formatRevisionValue(field: SnapshotField, value: string | number | null) {
  if (value === null) return 'Unavailable';
  if (typeof value === 'string') return value;
  if (field === 'fundingTarget' || field === 'unitPrice') return formatTaka(value);
  if (field === 'durationDays') return `${value} days`;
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
  closed: 'Closed',
};

export const isDraftEditable = (status: CampaignStatus) => status === 'draft' || status === 'rejected';

export function campaignErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.details.length) return error.details.join(' ');
  return error instanceof Error ? error.message : 'Could not load or save the campaign.';
}
