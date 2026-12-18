import type { QueryFilter } from 'mongoose';
import { CampaignFinancialModel, CampaignStatus } from '../common/enums';
import type { Campaign } from './schemas/campaign.schema';
import { approvedRepaymentFilter } from './repayment-campaign-gate';

export const lifecycleStatuses = [CampaignStatus.Active, CampaignStatus.Funded, CampaignStatus.Expired, CampaignStatus.Cancelled, CampaignStatus.Closed] as const;

export function campaignStatusAt(campaign: Pick<Campaign, 'status' | 'endsAt' | 'remainingUnits'> & Partial<Pick<Campaign, 'financialModel'>>, now: Date) {
  if (campaign.status !== CampaignStatus.Active) return campaign.status;
  if (campaign.remainingUnits === 0 && campaign.financialModel !== CampaignFinancialModel.Repayment) return CampaignStatus.Funded;
  if (campaign.remainingUnits > 0 && campaign.endsAt && campaign.endsAt <= now) return CampaignStatus.Expired;
  return CampaignStatus.Active;
}

export function campaignStatusFilter(status: CampaignStatus, now: Date): QueryFilter<Campaign> {
  switch (status) {
    case CampaignStatus.Active:
      return { status, remainingUnits: { $ne: 0 }, $nor: [{ endsAt: { $lte: now } }] };
    case CampaignStatus.Funded:
      return { $or: [{ status }, { status: CampaignStatus.Active, remainingUnits: 0, financialModel: { $ne: CampaignFinancialModel.Repayment } }] };
    case CampaignStatus.Expired:
      return { $or: [{ status }, { status: CampaignStatus.Active, remainingUnits: { $gt: 0 }, endsAt: { $lte: now } }] };
    default:
      return { status };
  }
}

export function acceptingInvestmentsFilter(now: Date) {
  const legacy = { financialModel: { $ne: CampaignFinancialModel.Repayment } };
  return { status: CampaignStatus.Active, endsAt: { $gt: now }, remainingUnits: { $gt: 0 },
    $or: [legacy, approvedRepaymentFilter] };
}
