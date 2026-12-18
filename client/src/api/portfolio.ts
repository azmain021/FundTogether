import { apiRequest } from './client';
import type { CampaignStatus, BusinessSector, CampaignFinancialState } from './types';

export type PortfolioHolding = CampaignFinancialState & {
  campaignId: string;
  title: string;
  sector: BusinessSector;
  units: number;
  totalCost: number;
  averageUnitPrice: number;
  firstPurchase: string;
  lastPurchase: string;
  status: CampaignStatus;
  percentFunded: number;
};

export type PortfolioResponse = {
  summary: {
    totalInvested: number;
    campaignCount: number;
    totalUnits: number;
    walletBalance: number;
    totalRefunded?: number;
  };
  holdings: PortfolioHolding[];
  refundedCampaigns?: Array<{ campaignId: string; title: string; totalRefunded: number }>;
  repaidCampaigns?: Array<{ campaignId: string; title: string }>;
  bySector: Array<{ sector: BusinessSector; amount: number; percent: number }>;
};

export const getPortfolio = (signal?: AbortSignal) =>
  apiRequest<PortfolioResponse>('/portfolio/me', { signal });
