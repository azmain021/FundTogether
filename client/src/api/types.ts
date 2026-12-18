// Mirrors server/src/common/enums.ts and the server's Mongoose schemas.
// Keep both sides in sync when a field or status changes.

export type BusinessType =
  | "sole_proprietorship"
  | "partnership"
  | "private_limited"
  | "cooperative"
  | "other";

export type BusinessSector =
  | "grocery_retail"
  | "restaurant_food"
  | "bakery"
  | "clothing_fashion"
  | "agriculture"
  | "manufacturing"
  | "renewable_energy"
  | "transportation_delivery"
  | "other";

export type BusinessSize = "micro" | "small" | "medium" | "large";

export type VerificationStatus = "draft" | "pending" | "changes_requested" | "approved" | "rejected";

export type CampaignStatus =
  | "draft"
  | "pending_review"
  | "rejected"
  | "approved"
  | "active"
  | "funded"
  | "expired"
  | "cancelled"
  | "closed";

import type { CampaignRepaymentSchedule, RepaymentAgreement } from './repayments';

export type CampaignFinancialState = {
  financialModel?: 'legacy' | 'repayment';
  settlementStatus?: 'escrow' | 'settled' | 'refund_pending' | 'refunded';
  settledAmount?: number;
  settledAt?: string;
  refundedAmount?: number;
  refundCompletedAt?: string;
  cancellationReason?: string;
  repaymentAgreement?: RepaymentAgreement;
  repaymentSchedule?: CampaignRepaymentSchedule;
  repaymentPaidInstallments?: number;
  nextRepaymentAt?: string;
  repaymentsCompletedAt?: string;
};

export type BusinessInput = {
  officialName: string;
  businessType: BusinessType;
  sector: BusinessSector;
  size: BusinessSize;
  establishedYear: number;
  operatingHistory?: string;
  employeeCount: number;
  division: string;
  district: string;
  address: string;
  description: string;
  website?: string | null;
  businessEmail: string;
  contactPhone: string;
};

export type Business = BusinessInput & {
  _id: string;
  ownerId?: string;
  verificationStatus: VerificationStatus;
  verifiedAt?: string;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type CampaignInput = {
  businessId: string;
  title: string;
  description: string;
  purpose: string;
  useOfFunds: string;
  fundingTarget: number;
  unitPrice: number;
  durationDays: number;
  repaymentAgreement?: RepaymentAgreement;
};

export type Campaign = CampaignInput & CampaignFinancialState & {
  _id: string;
  ownerId?: string;
  totalUnits: number;
  remainingUnits: number;
  status: CampaignStatus;
  version: number;
  startsAt?: string;
  endsAt?: string;
  firstInvestmentAt?: string;
  submittedAt?: string;
  latestReview?: CampaignReview | null;
  submittedSnapshot?: (CampaignInput & { totalUnits: number; remainingUnits: number }) | null;
  businessVerificationStatus?: VerificationStatus;
  createdAt: string;
  updatedAt: string;
};

export type CampaignReview = {
  decision: 'approved' | 'rejected';
  version: number;
  feedback?: string;
  reviewedAt?: string;
};

export type AdminCampaignStatus = 'all' | 'pending_review' | 'rejected' | 'active' | 'funded' | 'expired' | 'cancelled' | 'closed';

export type CampaignLifecycleEvent = {
  id: string;
  from: CampaignStatus;
  to: CampaignStatus;
  at: string;
  actorRole: 'system' | 'business_owner' | 'admin';
};

export type CampaignRevisionField = keyof Omit<CampaignInput, 'businessId' | 'repaymentAgreement'> | `repaymentAgreement.${keyof RepaymentAgreement}`;

type RevisionReview = Pick<CampaignReview, 'decision'> & {
  feedback: string | null;
  reviewedAt: string | null;
};

export type CampaignRevisionSummary = {
  version: number;
  submittedAt: string | null;
  snapshotAvailable: boolean;
  review: RevisionReview | null;
};

export type CampaignRevision = Omit<CampaignRevisionSummary, 'snapshotAvailable' | 'submittedAt'> & {
  submittedAt: string;
  snapshot: Record<CampaignRevisionField | 'totalUnits' | 'remainingUnits', string | number | null>;
  changedFields: CampaignRevisionField[];
};

export type CampaignRevisionDiff = {
  currentVersion: number;
  previousReview: (RevisionReview & { version: number }) | null;
  comparisonStatus: 'compared' | 'first_submission' | 'baseline_unavailable';
  changes: { field: CampaignRevisionField; before: string | number | null; after: string | number | null }[];
};

export type CampaignQueueItem = Pick<Campaign, '_id' | 'title' | 'version' | 'submittedAt' | 'endsAt' | 'fundingTarget' | 'unitPrice' | 'totalUnits' | 'remainingUnits' | 'status'> & CampaignFinancialState & {
  businessId: { officialName: string } | null;
};

export type PublishedCampaign = Pick<Campaign, '_id' | 'title' | 'fundingTarget' | 'unitPrice' | 'totalUnits' | 'remainingUnits' | 'startsAt' | 'endsAt'> & CampaignFinancialState & {
  status: 'active' | 'funded';
  businessSnapshot?: { name: string; sector: BusinessSector; division: string; district: string };
};

export type PublishedCampaignDetail = Omit<PublishedCampaign, 'status'> & Pick<Campaign, 'description' | 'purpose' | 'useOfFunds'> & {
  status: PublishedCampaign['status'] | 'expired' | 'cancelled' | 'closed';
  acceptingInvestments: boolean;
  businessProfile?: {
    officialName: string;
    businessType: BusinessType;
    sector: BusinessSector;
    size: BusinessSize;
    establishedYear: number;
    operatingHistory?: string;
    division: string;
    district: string;
    address: string;
    description: string;
    website?: string | null;
  };
  verification: { verifiedAt: string | null; verifiedDocumentTypes: string[] };
  fundingStats: {
    purchasedUnits: number;
    remainingUnits: number;
    percentFunded: number;
    uniqueInvestorCount: number;
    daysLeft: number;
  };
};
export type MarketplaceStatus = 'active' | 'funded';

export type MarketplaceSort =
  | 'newest'
  | 'ending_soon'
  | 'most_funded'
  | 'least_remaining';

export type MarketplaceCampaignQuery = {
  q?: string;
  sector?: BusinessSector;
  division?: string;
  district?: string;
  minTarget?: number;
  maxTarget?: number;
  status?: MarketplaceStatus;
  sort?: MarketplaceSort;
  page?: number;
  limit?: number;
};

export type MarketplaceCampaignResponse = {
  items: PublishedCampaign[];
  page: number;
  total: number;
};

export type WatchlistCampaign = {
  _id: string;
  title: string;
  fundingTarget: number;
  unitPrice: number;
  totalUnits: number;
  remainingUnits: number;
  status: CampaignStatus;
  startsAt?: string;
  endsAt?: string;
  businessSnapshot?: {
    name: string;
    sector: BusinessSector;
    division: string;
    district: string;
  };
  purchasedUnits: number;
  fundingProgress: number;
};

export type WatchlistItem = {
  _id: string;
  savedAt: string;
  campaign: WatchlistCampaign;
};
