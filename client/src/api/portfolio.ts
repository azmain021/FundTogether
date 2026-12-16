import { apiRequest } from './client';
import type { CampaignStatus, BusinessSector } from './types';

export type PortfolioHolding = {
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
  };
  holdings: PortfolioHolding[];
  bySector: Array<{ sector: BusinessSector; amount: number; percent: number }>;
};

export const getPortfolio = (signal?: AbortSignal) =>
  apiRequest<PortfolioResponse>('/portfolio/me', { signal });
