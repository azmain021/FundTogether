import { CampaignFinancialModel, CampaignSettlementStatus } from '../common/enums';

// The Phase 3 global gate is retired. Only campaigns with approved repayment
// terms and an open escrow state are eligible for new purchases.
export const approvedRepaymentFilter = {
  financialModel: CampaignFinancialModel.Repayment,
  settlementStatus: CampaignSettlementStatus.Escrow,
  repaymentAgreementApprovedAt: { $type: 'date' },
  repaymentAgreement: { $exists: true },
} as const;
