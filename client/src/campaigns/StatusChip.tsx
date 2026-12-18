import type { CampaignStatus } from '../api/types';
import { campaignStatusLabels } from './campaign-display';

const tones: Record<CampaignStatus, 'positive' | 'attention' | 'waiting' | 'neutral'> = {
  draft: 'neutral', pending_review: 'waiting', rejected: 'attention', approved: 'positive',
  active: 'positive', funded: 'positive', expired: 'neutral', cancelled: 'attention', closed: 'neutral',
};

/** Campaign status as a labelled chip; the tone supports the label and never replaces it. */
export default function StatusChip({ status }: { status: CampaignStatus }) {
  return <span className="status-chip" data-tone={tones[status]}>{campaignStatusLabels[status]}</span>;
}
