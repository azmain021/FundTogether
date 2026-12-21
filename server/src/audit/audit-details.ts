import { ApplicationStatus, AuditAction, CampaignStatus, DocumentStatus, VerificationStatus } from '../common/enums';
import type { AuditEvent } from './schemas/audit-event.schema';

export const auditEntityTypes = ['business_application', 'document', 'campaign', 'wallet', 'investment', 'transfer', 'user', 'deposit', 'withdrawal'] as const;

const statusValues = new Set<string>([
  ...Object.values(ApplicationStatus), ...Object.values(CampaignStatus),
  ...Object.values(DocumentStatus), ...Object.values(VerificationStatus),
]);

const reasons: Record<AuditAction, string> = {
  [AuditAction.WithdrawalRequested]: 'The owner requested a simulated business withdrawal.',
  [AuditAction.WithdrawalApproved]: 'An administrator approved a simulated business withdrawal.',
  [AuditAction.WithdrawalRejected]: 'An administrator rejected a simulated business withdrawal.',
  [AuditAction.BusinessWithdrawal]: 'The owner withdrew virtual funds from the business account.',
  [AuditAction.DepositRequested]: 'The owner requested simulated external business funding.',
  [AuditAction.DepositApproved]: 'An administrator approved a simulated business deposit.',
  [AuditAction.DepositRejected]: 'An administrator rejected a simulated business deposit.',
  [AuditAction.RepaymentReserved]: 'The entire installment was funded in the virtual repayment reserve.',
  [AuditAction.RepaymentPaid]: 'All installment credits were recorded.',
  [AuditAction.RepaymentOverdue]: 'The business account could not cover the installment.',
  [AuditAction.RepaymentRetried]: 'An administrator requested a repayment retry.',
  [AuditAction.RepaymentDefaulted]: 'An administrator documented a default on the outstanding installment.',
  [AuditAction.ApplicationSubmitted]: 'The owner submitted the business application.',
  [AuditAction.ApplicationReviewStarted]: 'An administrator started reviewing the application.',
  [AuditAction.DocumentReviewed]: 'An administrator recorded a document decision. Review notes are available on the original review.',
  [AuditAction.ChangesRequested]: 'An administrator sent the application back for document corrections.',
  [AuditAction.BusinessApproved]: 'An administrator approved the business application.',
  [AuditAction.BusinessRejected]: 'An administrator rejected the application. The explanation is available on the original decision.',
  [AuditAction.CampaignSubmitted]: 'The owner submitted the campaign for review.',
  [AuditAction.CampaignApproved]: 'An administrator approved and published the campaign.',
  [AuditAction.CampaignRejected]: 'An administrator rejected the campaign. Feedback is available on the original decision.',
  [AuditAction.CampaignStatusChanged]: 'The campaign changed status.',
  [AuditAction.WalletCreated]: 'A virtual account was opened.',
  [AuditAction.WalletTransfer]: 'An internal virtual transfer was recorded.',
  [AuditAction.CampaignSettled]: 'Campaign escrow was transferred to the virtual business account.',
  [AuditAction.CampaignRefunded]: 'All original virtual investments in the campaign were refunded.',
  [AuditAction.InvestmentRefunded]: 'The original virtual investment was refunded.',
  [AuditAction.InvestmentCreated]: 'A virtual investment purchase was confirmed.',
  [AuditAction.AdminLogin]: 'An administrator signed in successfully.',
};

export function auditReason(action: AuditAction, changes: AuditEvent['changes']) {
  if (action === AuditAction.CampaignStatusChanged) {
    switch (changes?.status?.after) {
      case CampaignStatus.Funded: return 'The campaign sold its last virtual unit.';
      case CampaignStatus.Expired: return 'The campaign deadline passed with virtual units remaining.';
      case CampaignStatus.Cancelled: return 'An administrator cancelled the campaign. The reason is recorded on the campaign.';
      case CampaignStatus.Closed: return 'The owner or an administrator closed a completed campaign.';
    }
  }
  return reasons[action];
}

export function safeAuditChanges(changes: AuditEvent['changes']) {
  const safe: Record<string, { before?: string | number; after?: string | number }> = {};
  for (const field of ['status', 'businessVerificationStatus', 'version', 'installmentNumber'] as const) {
    const change = changes?.[field];
    if (!change) continue;
    const safeValue = (value: unknown) => field === 'version' || field === 'installmentNumber'
      ? (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined)
      : (typeof value === 'string' && statusValues.has(value) ? value : undefined);
    const before = safeValue(change.before);
    const after = safeValue(change.after);
    if (after !== undefined && before !== after) safe[field] = { before, after };
  }
  return Object.keys(safe).length ? safe : undefined;
}
