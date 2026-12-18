import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { decideCampaign, getCampaign, getCampaignReviewQueue, getCampaignRevisionDiff } from '../api/campaigns';
import { ApiError } from '../api/client';
import type { AdminCampaignStatus, Campaign, CampaignQueueItem, CampaignRevisionDiff } from '../api/types';
import SiteHeader from '../layout/SiteHeader';
import AuditRecordTabs from '../audit/AuditRecordTabs';
import { formatTaka } from '../wallet/format-taka';
import { campaignErrorMessage, campaignStatusLabels, formatCampaignDate, useSecondsUntil } from './campaign-display';
import CampaignLifecyclePanel from './CampaignLifecyclePanel';
import { RepaymentScheduleTable, RepaymentTerms } from './RepaymentTerms';
import { useRepaymentPreview } from './repayment-display';
import CampaignRevisionComparison from './CampaignRevisionComparison';
import StatusChip from './StatusChip';
import FundingBar from '../funding/FundingBar';
import { verificationLabel } from '../reports/dashboard-data';

const queuePath = '/admin/campaigns';
const adminStatuses: AdminCampaignStatus[] = ['all', 'pending_review', 'rejected', 'active', 'funded', 'expired', 'cancelled', 'closed'];
const adminStatusLabel = (status: AdminCampaignStatus) => status === 'all' ? 'All statuses' : campaignStatusLabels[status];

function DecisionForm({ campaign, onConflict }: { campaign: Campaign; onConflict: () => void }) {
  const navigate = useNavigate();
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [feedback, setFeedback] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const canApprove = campaign.businessVerificationStatus === 'approved';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setError('');
    const message = feedback.trim();
    if (decision === 'rejected' && !message) {
      setError('Enter feedback for the owner before rejecting.');
      return;
    }
    setWorking(true);
    try {
      await decideCampaign(campaign._id, { decision, version: campaign.version, feedback: message || undefined });
      void navigate(queuePath, { replace: true, state: { decisionMessage: decision === 'approved' ? 'Campaign published.' : 'Campaign rejected.' } });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) onConflict();
      else setError(campaignErrorMessage(cause));
    } finally {
      setWorking(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 border-t border-divider pt-5" aria-busy={working}>
      <h3 className="text-lg font-bold">Decision</h3>
      {!canApprove && <p className="mt-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">Publication requires the linked business to be approved.</p>}
      <div className="mt-3 grid items-end gap-3 rounded-xl border border-divider p-4 sm:grid-cols-[minmax(8rem,13rem)_minmax(0,1fr)_auto]">
        <label className="grid gap-1.5 text-sm font-semibold">Decision
          <select id="campaign-review-decision" value={decision} onChange={event => { setDecision(event.target.value === 'rejected' ? 'rejected' : 'approved'); setError(''); }} disabled={working} className="capital-field capital-select text-sm">
            <option value="approved">Approve and publish</option>
            <option value="rejected">Reject</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-semibold">
          <span>Feedback{decision === 'rejected' && ' (required)'}</span>
          <textarea rows={1} maxLength={2000} required={decision === 'rejected'} value={feedback} onChange={event => setFeedback(event.target.value)} disabled={working}
            placeholder={decision === 'rejected' ? 'Tell the owner what to change' : 'Optional'} className="capital-field resize-y text-sm" />
        </label>
        <button type="submit" disabled={working || (decision === 'approved' && !canApprove)} className="capital-button bg-primary text-sm text-white hover:bg-ink hover:text-white">
          {working ? 'Saving…' : decision === 'approved' ? 'Publish' : 'Reject'}
        </button>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    </form>
  );
}

function ReviewDetails({ campaign, onConflict }: { campaign: Campaign; onConflict: () => void }) {
  const [closed, setClosed] = useState<Campaign>();
  const current = closed ?? campaign;
  const seconds = useSecondsUntil(current.status === 'active' ? current.endsAt : undefined);
  const status = current.status === 'active' && seconds === 0 ? 'expired' : current.status;
  const snapshot = campaign.submittedSnapshot;
  const source = snapshot ?? campaign;
  const repaymentPreview = useRepaymentPreview(current.repaymentSchedule ? undefined : source.repaymentAgreement, source.fundingTarget);
  const { _id: id, version } = campaign;
  const pending = campaign.status === 'pending_review';
  const canCompare = pending && !!snapshot;
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ retry: number; diff?: CampaignRevisionDiff; error?: string; stale?: boolean }>();

  useEffect(() => {
    if (!canCompare) return;
    const controller = new AbortController();
    getCampaignRevisionDiff(id, controller.signal).then(diff => {
      if (!controller.signal.aborted) setResult(diff.currentVersion === version ? { retry, diff } : { retry, stale: true });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 409) setResult({ retry, stale: true });
      else setResult({ retry, error: campaignErrorMessage(cause) });
    });
    return () => controller.abort();
  }, [canCompare, id, version, retry]);

  const comparison = canCompare && result?.retry === retry ? result : undefined;
  const live = ['active', 'funded', 'expired', 'cancelled', 'closed'].includes(status);
  const sold = current.totalUnits - current.remainingUnits;
  const fundedPercent = current.totalUnits ? sold / current.totalUnits * 100 : 0;
  const refundOutcome = current.settlementStatus === 'refund_pending' || current.settlementStatus === 'refunded';
  return (
    <>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-bold leading-snug">{source.title}</h2>
          <p className="mt-1 text-sm text-muted">Version {version}{campaign.submittedAt && ` · Submitted ${formatCampaignDate(campaign.submittedAt)}`}</p>
        </div>
        <StatusChip status={status} />
      </div>
      <dl className="dashboard-stats mt-4">
        <div><dt>Virtual funding target</dt><dd className="dashboard-stat-value">{formatTaka(source.fundingTarget)}</dd></div>
        <div><dt>Virtual unit price</dt><dd className="dashboard-stat-value">{formatTaka(source.unitPrice)}</dd></div>
        <div><dt>{live ? 'Units sold' : 'Total units'}</dt><dd className="dashboard-stat-value">{live ? `${sold.toLocaleString('en-BD')} of ${source.totalUnits.toLocaleString('en-BD')}` : source.totalUnits.toLocaleString('en-BD')}</dd></div>
        <div><dt>Fundraising duration</dt><dd className="dashboard-stat-value">{source.durationDays} days</dd>{current.endsAt && live && <dd className="dashboard-stat-detail">Ends {formatCampaignDate(current.endsAt)}</dd>}</div>
      </dl>
      {live && <div className="mt-3 grid gap-1.5">
        <p className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-bold">{Math.round(fundedPercent)}% {refundOutcome ? 'originally funded' : 'funded'}</span><span className="text-muted">{formatTaka(sold * source.unitPrice)} {refundOutcome ? 'originally collected' : 'raised'}</span></p>
        <FundingBar percent={fundedPercent} />
      </div>}
      {source.repaymentAgreement && <section className="mt-5 border-t border-divider pt-4">
        <h3 className="mb-3 font-bold">Repayment agreement</h3>
        <RepaymentTerms agreement={source.repaymentAgreement} />
        {current.repaymentSchedule ? <RepaymentScheduleTable preview={current.repaymentSchedule} actualDates /> : <>
          {repaymentPreview.loading && <p role="status" className="mt-3 text-sm text-muted">Calculating repayment obligations…</p>}
          {repaymentPreview.error && <p role="alert" className="mt-3 text-sm text-error-text">{repaymentPreview.error}</p>}
          {repaymentPreview.preview && <RepaymentScheduleTable preview={repaymentPreview.preview} title="Expected full-target repayment preview" campaignEstimate />}
        </>}
      </section>}
      <dl className="mt-5 grid gap-4 break-words text-sm leading-6 lg:grid-cols-2">
        <div><dt className="font-bold">Description</dt><dd className="whitespace-pre-wrap text-muted">{source.description}</dd></div>
        <div><dt className="font-bold">Funding purpose</dt><dd className="whitespace-pre-wrap text-muted">{source.purpose}</dd></div>
        <div><dt className="font-bold">Use of funds</dt><dd className="whitespace-pre-wrap text-muted">{source.useOfFunds}</dd></div>
        {campaign.businessVerificationStatus && <div><dt className="font-bold">Business verification</dt><dd className="text-muted">{verificationLabel(campaign.businessVerificationStatus)}</dd></div>}
        {campaign.latestReview && !comparison?.diff?.previousReview && <div>
          <dt className="font-bold">Latest decision · Version {campaign.latestReview.version}</dt>
          <dd className="whitespace-pre-wrap break-words text-muted">{campaign.latestReview.feedback || campaign.latestReview.decision}</dd>
        </div>}
      </dl>
      {pending && !snapshot && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-800">This campaign has no saved submission for review.</p>}
      {canCompare && !comparison && <p role="status" className="mt-5 text-sm text-muted">Loading submission comparison…</p>}
      {comparison?.diff && <CampaignRevisionComparison diff={comparison.diff} />}
      {comparison?.error && <div className="mt-5 border-t border-divider pt-4 text-sm">
        <p role="alert" className="text-error-text">Could not load the comparison. {comparison.error}</p>
        <button type="button" className="min-h-11 font-semibold text-primary underline focus-visible:outline-2 focus-visible:outline-focus" onClick={() => setRetry(value => value + 1)}>Retry comparison</button>
      </div>}
      {comparison?.stale && <div className="mt-5 border-t border-divider pt-4 text-sm">
        <p role="alert" className="text-error-text">The campaign changed during review.</p>
        <button type="button" className="min-h-11 font-semibold text-primary underline focus-visible:outline-2 focus-visible:outline-focus" onClick={onConflict}>Load latest campaign</button>
      </div>}
      {comparison && !comparison.stale && <DecisionForm campaign={campaign} onConflict={onConflict} />}
      {live && <CampaignLifecyclePanel campaign={current} onClosed={setClosed} admin />}
    </>
  );
}

type Result = { key: string; queue?: CampaignQueueItem[]; campaign?: Campaign; error?: string };

export default function AdminCampaignReview() {
  const { id } = useParams();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const selected = adminStatuses.find(status => status === search.get('status')) ?? 'pending_review';
  const [retry, setRetry] = useState(0);
  const key = `${id ?? 'queue'}:${selected}:${retry}`;
  const [result, setResult] = useState<Result>();
  const [changedId, setChangedId] = useState<string>();

  function reloadAfterConflict() {
    setChangedId(id);
    setRetry(value => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const request = id
      ? getCampaign(id, controller.signal).then(campaign => ({ key, campaign }))
      : getCampaignReviewQueue(selected, controller.signal).then(queue => ({ key, queue }));
    request.then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setResult({ key, error: campaignErrorMessage(cause) });
    });
    return () => controller.abort();
  }, [id, key, selected]);

  const current = result?.key === key ? result : undefined;
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container workspace-page">
        {id && <Link to={`${queuePath}?status=${selected}`} className="workspace-back">Campaign reviews</Link>}
        <h1 className="dashboard-title">{id ? 'Review campaign' : 'Campaign reviews'}</h1>
        <section className="mt-4 workspace-card">
          {!id && <div className="mb-4">
            <label htmlFor="admin-campaign-status" className="text-sm font-semibold">Status</label>
            <select id="admin-campaign-status" value={selected} onChange={event => setSearch({ status: event.target.value })}
              className="capital-field capital-select mt-2 max-w-xs text-sm">
              {adminStatuses.map(status => <option key={status} value={status}>{adminStatusLabel(status)}</option>)}
            </select>
          </div>}
          {!id && location.state?.decisionMessage && <p role="status" className="mb-5 rounded-xl bg-capital-quiet p-4 text-sm text-primary">{location.state.decisionMessage}</p>}
          {!current && <p role="status" className="text-sm text-muted">Loading campaign review…</p>}
          {current?.error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
            {current.error}{' '}<button type="button" onClick={() => setRetry(value => value + 1)} className="font-bold underline">Try again</button>
          </p>}
          {current?.campaign && id && <>
            {changedId === id && <p role="status" className="mb-4 rounded-md bg-canvas p-3 text-sm text-ink">The campaign changed. The latest record is shown below.</p>}
            <AuditRecordTabs key={id} target={{ type: 'campaign', id, label: 'Campaign' }}>
              <ReviewDetails key={key} campaign={current.campaign} onConflict={reloadAfterConflict} />
            </AuditRecordTabs>
          </>}
          {current?.queue && (current.queue.length > 0 ? (
            <ul className="divide-y divide-divider border-t border-divider">
              {current.queue.map(campaign => {
                const sold = campaign.totalUnits - campaign.remainingUnits;
                const percent = campaign.totalUnits ? sold / campaign.totalUnits * 100 : 0;
                const reviewing = campaign.status === 'pending_review';
                return <li key={campaign._id} className="campaign-row">
                  <div className="min-w-0">
                    <h2 className="break-words font-bold leading-snug">{campaign.title}</h2>
                    <p className="mt-0.5 text-sm text-muted">
                      {campaign.businessId?.officialName ?? 'Business unavailable'}
                      {reviewing && ` · Version ${campaign.version}`}
                      {campaign.submittedAt && ` · Submitted ${formatCampaignDate(campaign.submittedAt)}`}
                    </p>
                  </div>
                  <div className="campaign-row-progress">
                    {['active', 'funded', 'expired', 'cancelled', 'closed'].includes(campaign.status) ? <>
                      <p className="flex flex-wrap justify-between gap-3 text-sm"><span className="font-bold tabular-nums">{Math.round(percent)}% {campaign.settlementStatus === 'refund_pending' || campaign.settlementStatus === 'refunded' ? 'originally funded' : 'funded'}</span><span className="text-muted tabular-nums">{formatTaka(campaign.fundingTarget)} target</span></p>
                      <FundingBar percent={percent} />
                    </> : <p className="text-sm text-muted">{formatTaka(campaign.fundingTarget)} target · {campaign.totalUnits.toLocaleString('en-BD')} units</p>}
                  </div>
                  <StatusChip status={campaign.status} />
                  <Link to={`${queuePath}/${campaign._id}?status=${selected}`} aria-label={`${reviewing ? 'Review' : 'View'} ${campaign.title}`} className="capital-button text-sm">{reviewing ? 'Review' : 'View'}</Link>
                </li>;
              })}
            </ul>
          ) : <p className="text-sm text-muted">{selected === 'pending_review' ? 'No campaigns are waiting for review.' : selected === 'all' ? 'No campaigns have been submitted yet.' : 'No campaigns have this status.'}</p>)}
        </section>
      </main>
    </div>
  );
}
