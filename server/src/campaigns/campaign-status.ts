import type { QueryFilter } from 'mongoose';
import { CampaignStatus } from '../common/enums';
import type { Campaign } from './schemas/campaign.schema';

export const lifecycleStatuses = [CampaignStatus.Active, CampaignStatus.Funded, CampaignStatus.Expired, CampaignStatus.Closed] as const;

export function campaignStatusAt(campaign: Pick<Campaign, 'status' | 'endsAt' | 'remainingUnits'>, now: Date) {
  if (campaign.status !== CampaignStatus.Active) return campaign.status;
  if (campaign.remainingUnits === 0) return CampaignStatus.Funded;
  if (campaign.remainingUnits > 0 && campaign.endsAt && campaign.endsAt <= now) return CampaignStatus.Expired;
  return CampaignStatus.Active;
}

export function campaignStatusFilter(status: CampaignStatus, now: Date): QueryFilter<Campaign> {
  switch (status) {
    case CampaignStatus.Active:
      return { status, remainingUnits: { $ne: 0 }, $nor: [{ endsAt: { $lte: now } }] };
    case CampaignStatus.Funded:
      return { $or: [{ status }, { status: CampaignStatus.Active, remainingUnits: 0 }] };
    case CampaignStatus.Expired:
      return { $or: [{ status }, { status: CampaignStatus.Active, remainingUnits: { $gt: 0 }, endsAt: { $lte: now } }] };
    default:
      return { status };
  }
}

export function acceptingInvestmentsFilter(now: Date) {
  return { status: CampaignStatus.Active, endsAt: { $gt: now }, remainingUnits: { $gt: 0 } };
}
