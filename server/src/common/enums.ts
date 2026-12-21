// Shared status and classification values used by schemas (Models), DTOs and
// services. Agree on changes with the team: the React client mirrors these
// values in client/src/api/types.ts.

export enum UserRole {
  Investor = 'investor',
  BusinessOwner = 'business_owner',
  Admin = 'admin',
}

export enum BusinessType {
  SoleProprietorship = 'sole_proprietorship',
  Partnership = 'partnership',
  PrivateLimited = 'private_limited',
  Cooperative = 'cooperative',
  Other = 'other',
}

export enum BusinessSector {
  GroceryRetail = 'grocery_retail',
  RestaurantFood = 'restaurant_food',
  Bakery = 'bakery',
  ClothingFashion = 'clothing_fashion',
  Agriculture = 'agriculture',
  Manufacturing = 'manufacturing',
  RenewableEnergy = 'renewable_energy',
  TransportationDelivery = 'transportation_delivery',
  Other = 'other',
}

export enum BusinessSize {
  Micro = 'micro',
  Small = 'small',
  Medium = 'medium',
  Large = 'large',
}

export enum VerificationStatus {
  Draft = 'draft',
  Pending = 'pending',
  ChangesRequested = 'changes_requested',
  Approved = 'approved',
  Rejected = 'rejected',
}

export enum CampaignStatus {
  Draft = 'draft',
  PendingReview = 'pending_review',
  Rejected = 'rejected',
  Approved = 'approved',
  Active = 'active',
  Funded = 'funded',
  Expired = 'expired',
  Cancelled = 'cancelled',
  Closed = 'closed',
}

export enum CampaignFinancialModel {
  Legacy = 'legacy',
  Repayment = 'repayment',
}

export enum CampaignSettlementStatus {
  Escrow = 'escrow',
  Settled = 'settled',
  RefundPending = 'refund_pending',
  Refunded = 'refunded',
}

export enum DocumentStatus {
  Uploaded = 'uploaded',
  Accepted = 'accepted',
  ReplacementRequested = 'replacement_requested',
  Rejected = 'rejected',
  Superseded = 'superseded',
}

export enum ApplicationStatus {
  Submitted = 'submitted',
  UnderReview = 'under_review',
  ChangesRequested = 'changes_requested',
  Approved = 'approved',
  Rejected = 'rejected',
}

export enum ReviewDecision {
  Approved = 'approved',
  Rejected = 'rejected',
}

export enum DocumentReviewDecision {
  Accepted = 'accepted',
  ReplacementRequested = 'replacement_requested',
  Rejected = 'rejected',
}

export enum TransactionType {
  BusinessDeposit = 'business_deposit',
  BusinessWithdrawal = 'business_withdrawal',
  FixtureIncome = 'fixture_income',
  RepaymentCredit = 'repayment_credit',
  StarterCredit = 'starter_credit',
  InvestmentDebit = 'investment_debit',
  TransferDebit = 'transfer_debit',
  TransferCredit = 'transfer_credit',
}

export enum WalletAccountType {
  RepaymentReserve = 'repayment_reserve',
  Investor = 'investor',
  Business = 'business',
  Escrow = 'escrow',
}

export enum InvestmentStatus {
  FullyRepaid = 'fully_repaid',
  Confirmed = 'confirmed',
  Refunded = 'refunded',
}

export enum AnalyticsReportStatus {
  Generating = 'generating',
  Generated = 'generated',
  Failed = 'failed',
}

export enum NotificationType {
  WithdrawalApproved = 'withdrawal_approved',
  WithdrawalRejected = 'withdrawal_rejected',
  DepositApproved = 'deposit_approved',
  DepositRejected = 'deposit_rejected',
  RepaymentPaid = 'repayment_paid',
  RepaymentOverdue = 'repayment_overdue',
  ApplicationSubmitted = 'application_submitted',
  DocumentReplacementRequested = 'document_replacement_requested',
  BusinessApproved = 'business_approved',
  BusinessRejected = 'business_rejected',
  CampaignApproved = 'campaign_approved',
  CampaignRejected = 'campaign_rejected',
  CampaignFunded = 'campaign_funded',
  CampaignExpired = 'campaign_expired',
  CampaignCancelled = 'campaign_cancelled',
  CampaignRefunded = 'campaign_refunded',
  InvestmentRefunded = 'investment_refunded',
  CampaignClosed = 'campaign_closed',
  InvestmentConfirmed = 'investment_confirmed',
  NewInvestment = 'new_investment',
}

export enum AuditAction {
  BusinessWithdrawal = 'BUSINESS_WITHDRAWAL',
  WithdrawalRequested = 'WITHDRAWAL_REQUESTED',
  WithdrawalApproved = 'WITHDRAWAL_APPROVED',
  WithdrawalRejected = 'WITHDRAWAL_REJECTED',
  DepositRequested = 'DEPOSIT_REQUESTED',
  DepositApproved = 'DEPOSIT_APPROVED',
  DepositRejected = 'DEPOSIT_REJECTED',
  RepaymentReserved = 'REPAYMENT_RESERVED',
  RepaymentPaid = 'REPAYMENT_PAID',
  RepaymentOverdue = 'REPAYMENT_OVERDUE',
  RepaymentRetried = 'REPAYMENT_RETRIED',
  RepaymentDefaulted = 'REPAYMENT_DEFAULTED',
  ApplicationSubmitted = 'APPLICATION_SUBMITTED',
  ApplicationReviewStarted = 'APPLICATION_REVIEW_STARTED',
  DocumentReviewed = 'DOCUMENT_REVIEWED',
  ChangesRequested = 'CHANGES_REQUESTED',
  BusinessApproved = 'BUSINESS_APPROVED',
  BusinessRejected = 'BUSINESS_REJECTED',
  CampaignSubmitted = 'CAMPAIGN_SUBMITTED',
  CampaignApproved = 'CAMPAIGN_APPROVED',
  CampaignRejected = 'CAMPAIGN_REJECTED',
  CampaignStatusChanged = 'CAMPAIGN_STATUS_CHANGED',
  WalletCreated = 'WALLET_CREATED',
  WalletTransfer = 'WALLET_TRANSFER',
  CampaignSettled = 'CAMPAIGN_SETTLED',
  CampaignRefunded = 'CAMPAIGN_REFUNDED',
  InvestmentRefunded = 'INVESTMENT_REFUNDED',
  InvestmentCreated = 'INVESTMENT_CREATED',
  AdminLogin = 'ADMIN_LOGIN',
}
