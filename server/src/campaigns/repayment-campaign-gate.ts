import { CampaignFinancialModel, CampaignSettlementStatus } from '../common/enums';

// Eligibility
// Require approved terms and open escrow.
export const approvedRepaymentFilter = {
  financialModel: CampaignFinancialModel.Repayment,
  settlementStatus: CampaignSettlementStatus.Escrow,
  repaymentAgreementApprovedAt: { $type: 'date' },
  repaymentAgreement: { $exists: true },
} as const;
