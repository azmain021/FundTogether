import { apiRequest } from './client';

export const auditActions = [
  'BUSINESS_WITHDRAWAL', 'WITHDRAWAL_REQUESTED', 'WITHDRAWAL_APPROVED', 'WITHDRAWAL_REJECTED', 'DEPOSIT_REQUESTED', 'DEPOSIT_APPROVED', 'DEPOSIT_REJECTED',
  'REPAYMENT_RESERVED', 'REPAYMENT_PAID', 'REPAYMENT_OVERDUE', 'REPAYMENT_RETRIED', 'REPAYMENT_DEFAULTED',
  'APPLICATION_SUBMITTED', 'APPLICATION_REVIEW_STARTED', 'DOCUMENT_REVIEWED', 'CHANGES_REQUESTED',
  'BUSINESS_APPROVED', 'BUSINESS_REJECTED', 'CAMPAIGN_SUBMITTED', 'CAMPAIGN_APPROVED', 'CAMPAIGN_REJECTED',
  'CAMPAIGN_STATUS_CHANGED', 'WALLET_CREATED', 'WALLET_TRANSFER', 'CAMPAIGN_SETTLED', 'CAMPAIGN_REFUNDED', 'INVESTMENT_REFUNDED', 'INVESTMENT_CREATED', 'ADMIN_LOGIN',
] as const;

export const auditEntityTypes = ['business_application', 'document', 'campaign', 'wallet', 'investment', 'transfer', 'user', 'deposit', 'withdrawal'] as const;

export type AuditEvent = {
  _id: string;
  actorId?: string;
  actorRole: 'admin' | 'business_owner' | 'investor' | 'system';
  action: typeof auditActions[number];
  entityType: typeof auditEntityTypes[number] | 'unknown';
  entityId: string;
  applicationId?: string;
  createdAt: string;
  reason?: string;
  changes?: Record<string, { before?: string | number; after: string | number }>;
};

export type AuditPage = { items: AuditEvent[]; page: number; pageSize: number; hasNext: boolean };

export function getAuditEvents(query: URLSearchParams, signal: AbortSignal) {
  return apiRequest<AuditPage>(`/admin/audit-events?${query.toString()}`, { signal });
}

export function getAuditTimeline(type: AuditEvent['entityType'], id: string, page: number, signal: AbortSignal) {
  return apiRequest<AuditPage>(`/admin/audit-events/entity/${encodeURIComponent(type)}/${encodeURIComponent(id)}?page=${page}`, { signal });
}
