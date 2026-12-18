import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { getMyBusiness } from '../api/businesses';
import { listMyCampaigns } from '../api/campaigns';
import type { Business, Campaign, CampaignStatus } from '../api/types';
import OnboardingLayout from '../onboarding/OnboardingLayout';
import { campaignErrorMessage, campaignStatusLabels, isApprovedEditWindow, isDraftEditable } from './campaign-display';
import CampaignDeadline from './CampaignDeadline';
import StatusChip from './StatusChip';
import FundingBar from '../funding/FundingBar';
import { formatTaka } from '../wallet/format-taka';

const live = new Set<CampaignStatus>(['active', 'funded', 'expired', 'cancelled', 'closed']);


type ListState = {
  requestKey: string;
  campaigns: Campaign[];
  business: Business | null;
  error: string;
};

export default function CampaignList() {
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const selected = search.get('status');
  const status = selected && Object.hasOwn(campaignStatusLabels, selected) ? selected as CampaignStatus : undefined;
  const [retry, setRetry] = useState(0);
  const requestKey = `${status ?? ''}:${retry}`;
  const [state, setState] = useState<ListState>();

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getMyBusiness(controller.signal), listMyCampaigns(status, controller.signal)])
      .then(([business, campaigns]) => {
        if (!controller.signal.aborted) setState({ requestKey, business, campaigns, error: '' });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ requestKey, business: null, campaigns: [], error: campaignErrorMessage(error) });
      });
    return () => controller.abort();
  }, [requestKey, status]);

  const result = state?.requestKey === requestKey ? state : undefined;
  const approved = result?.business?.verificationStatus === 'approved';

  return (
    <OnboardingLayout title="My campaigns" description="Create and manage campaigns and track their outcomes.">
      <div className="workspace-card">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <label className="text-sm font-semibold">
            Status
            <select
              value={status ?? ''}
              onChange={event => setSearch(event.target.value ? { status: event.target.value } : {})}
              className="capital-field capital-select mt-1.5 min-w-48 text-sm"
            >
              <option value="">All statuses</option>
              {Object.entries(campaignStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {approved && <Link to="/business/campaigns/new" className="capital-button capital-action">Create campaign</Link>}
        </div>
        {!result && <p role="status" className="mt-6 text-sm text-muted">Loading campaigns…</p>}
        {location.state?.archived && <p role="status" className="mt-6 rounded-xl bg-capital-quiet p-4 text-sm text-primary">Campaign archived.</p>}
        {result?.error && <div role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {result.error} <button type="button" className="ml-2 font-semibold underline" onClick={() => setRetry(attempt => attempt + 1)}>Try again</button>
        </div>}
        {result && !result.error && <>
          {!approved && <p className="mt-6 rounded-xl bg-canvas p-4 text-sm leading-6 text-muted">
            {result.business ? 'Your business needs approval before you can create a campaign.' : 'Set up your business profile before creating a campaign.'}
            {' '}<Link to={result.business ? '/business/review-status' : '/business/profile'} className="font-bold text-primary underline">
              {result.business ? 'Check verification status' : 'Open business profile'}
            </Link>
          </p>}
          {result.campaigns.length === 0 && <p className="mt-6 border-t border-divider pt-6 text-sm text-muted">
            {status ? 'No campaigns have this status.' : 'You have no campaigns yet.'}
          </p>}
          <ul className="mt-4 divide-y divide-divider border-t border-divider">
            {result.campaigns.map(campaign => {
              const sold = campaign.totalUnits - campaign.remainingUnits;
              const percent = campaign.totalUnits ? sold / campaign.totalUnits * 100 : 0;
              return <li key={campaign._id} className="campaign-row">
                <div className="min-w-0">
                  <h2 className="break-words font-bold leading-snug">{campaign.title}</h2>
                  <p className="mt-0.5 text-sm text-muted">
                    {formatTaka(campaign.fundingTarget)} target · {campaign.totalUnits.toLocaleString('en-BD')} units at {formatTaka(campaign.unitPrice)} · {campaign.durationDays} days
                  </p>
                  {campaign.status === 'active' && campaign.endsAt && <p className="mt-0.5 text-sm text-muted"><CampaignDeadline deadline={campaign.endsAt} /></p>}
                </div>
                <div className="campaign-row-progress">
                  {live.has(campaign.status) ? <>
                    <p className="flex flex-wrap justify-between gap-3 text-sm"><span className="font-bold tabular-nums">{Math.round(percent)}% {campaign.settlementStatus === 'refund_pending' || campaign.settlementStatus === 'refunded' ? 'originally funded' : 'funded'}</span><span className="text-muted tabular-nums">{formatTaka(sold * campaign.unitPrice)}</span></p>
                    <FundingBar percent={percent} />
                  </> : <p className="text-sm text-muted">{campaign.status === 'draft' ? 'Not submitted yet' : campaign.status === 'rejected' ? 'Needs changes before resubmitting' : 'Awaiting review'}</p>}
                </div>
                <StatusChip status={campaign.status} />
                {(() => {
                  // The accessible name starts with the visible word so voice commands match.
                  const action = approved && result.business?._id === campaign.businessId && (isDraftEditable(campaign.status) || isApprovedEditWindow(campaign)) ? 'Edit' : 'View';
                  return <Link to={`/business/campaigns/${campaign._id}`} aria-label={`${action} ${campaign.title}`} className="capital-button text-sm">{action}</Link>;
                })()}
              </li>;
            })}
          </ul>
        </>}
      </div>
    </OnboardingLayout>
  );
}
