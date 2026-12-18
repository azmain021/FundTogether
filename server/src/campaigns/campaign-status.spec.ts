import { CampaignFinancialModel, CampaignStatus } from '../common/enums';
import { acceptingInvestmentsFilter, campaignStatusAt } from './campaign-status';
import { approvedRepaymentFilter } from './repayment-campaign-gate';

describe('effective campaign status', () => {
  const endsAt = new Date('2026-12-01T10:00:00Z');
  const active = { status: CampaignStatus.Active, remainingUnits: 10, endsAt };

  it('changes from active to expired at the exact deadline', () => {
    expect(campaignStatusAt(active, new Date(endsAt.getTime() - 1))).toBe(CampaignStatus.Active);
    expect(campaignStatusAt(active, endsAt)).toBe(CampaignStatus.Expired);
  });

  it('keeps stored outcomes and recognizes an earlier sellout even after the deadline passes', () => {
    expect(campaignStatusAt({ ...active, remainingUnits: 0 }, endsAt)).toBe(CampaignStatus.Funded);
    expect(campaignStatusAt({ ...active, status: CampaignStatus.Closed }, endsAt)).toBe(CampaignStatus.Closed);
    expect(campaignStatusAt({ ...active, endsAt: undefined }, endsAt)).toBe(CampaignStatus.Active);
  });

  it('requires actual settlement for a repayment-model sellout and approved terms for purchases', () => {
    expect(campaignStatusAt({ ...active, remainingUnits: 0, financialModel: CampaignFinancialModel.Repayment }, endsAt)).toBe(CampaignStatus.Active);
    expect(acceptingInvestmentsFilter(endsAt).$or).toContainEqual(approvedRepaymentFilter);
  });
});
