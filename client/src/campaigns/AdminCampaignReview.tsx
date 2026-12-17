import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { decideCampaign, getCampaign, getCampaignReviewQueue, getCampaignRevisionDiff } from '../api/campaigns';
import { ApiError } from '../api/client';
import type { AdminCampaignStatus, Campaign, CampaignQueueItem, CampaignRevisionDiff } from '../api/types';
import AccountLinks from '../auth/AccountLinks';
import AuditRecordTabs from '../audit/AuditRecordTabs';
import { formatTaka } from '../wallet/format-taka';
import { campaignErrorMessage, campaignStatusLabels, formatCampaignDate, useSecondsUntil } from './campaign-display';
import CampaignLifecyclePanel from './CampaignLifecyclePanel';
import CampaignRevisionComparison from './CampaignRevisionComparison';

const queuePath = '/admin/campaigns';
const adminStatuses: AdminCampaignStatus[] = ['pending_review', 'active', 'funded', 'expired', 'closed'];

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
    <form onSubmit={submit} className="mt-6 space-y-4 border-t border-[#E3EAF0] pt-6" aria-busy={working}>
      {!canApprove && <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Publication requires the linked business to be approved.</p>}
      <div>
        <label htmlFor="campaign-review-decision" className="block text-sm font-semibold">Decision</label>
        <select id="campaign-review-decision" value={decision} onChange={event => { setDecision(event.target.value === 'rejected' ? 'rejected' : 'approved'); setError(''); }} disabled={working} className="mt-2 block rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 text-sm font-semibold">
          <option value="approved">Approve and publish</option>
          <option value="rejected">Reject</option>
        </select>
      </div>
      <label className="block text-sm font-semibold">
        {decision === 'rejected' ? 'Feedback (required)' : 'Feedback (optional)'}
        <textarea rows={4} maxLength={2000} required={decision === 'rejected'} value={feedback} onChange={event => setFeedback(event.target.value)} disabled={working} className="mt-2 block w-full rounded-xl border border-[#CBD5E1] px-3 py-2.5" />
      </label>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      <button type="submit" disabled={working || (decision === 'approved' && !canApprove)} className="rounded-xl bg-[#047857] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">
        {working ? 'Saving decision…' : decision === 'approved' ? 'Publish campaign' : 'Reject campaign'}
      </button>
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
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="mt-3 break-words text-2xl font-bold">{source.title}</h2>
          <p className="mt-2 text-sm text-[#526B82]">Version {version}{campaign.submittedAt && ` · Submitted ${formatCampaignDate(campaign.submittedAt)}`}</p>
        </div>
        <span className="rounded-full bg-[#EDF2F7] px-3 py-1 text-xs font-bold">{campaignStatusLabels[status]}</span>
      </div>
      <dl className="mt-6 grid gap-4 rounded-xl bg-[#F1F5F9] p-4 sm:grid-cols-4">
        <div><dt className="text-xs text-[#526B82]">Virtual funding target</dt><dd className="mt-1 font-bold">{formatTaka(source.fundingTarget)}</dd></div>
        <div><dt className="text-xs text-[#526B82]">Virtual unit price</dt><dd className="mt-1 font-bold">{formatTaka(source.unitPrice)}</dd></div>
        <div><dt className="text-xs text-[#526B82]">Total units</dt><dd className="mt-1 font-bold">{source.totalUnits.toLocaleString('en-BD')}</dd></div>
        <div><dt className="text-xs text-[#526B82]">Duration</dt><dd className="mt-1 font-bold">{source.durationDays} days</dd></div>
      </dl>
      <dl className="mt-6 space-y-4 break-words text-sm leading-6">
        <div><dt className="font-bold">Description</dt><dd className="whitespace-pre-wrap text-[#526B82]">{source.description}</dd></div>
        <div><dt className="font-bold">Funding purpose</dt><dd className="whitespace-pre-wrap text-[#526B82]">{source.purpose}</dd></div>
        <div><dt className="font-bold">Use of funds</dt><dd className="whitespace-pre-wrap text-[#526B82]">{source.useOfFunds}</dd></div>
        {campaign.businessVerificationStatus && <div><dt className="font-bold">Business verification</dt><dd className="capitalize text-[#526B82]">{campaign.businessVerificationStatus.replaceAll('_', ' ')}</dd></div>}
        {campaign.latestReview && !comparison?.diff?.previousReview && <div>
          <dt className="font-bold">Latest decision · Version {campaign.latestReview.version}</dt>
          <dd className="whitespace-pre-wrap break-words text-[#526B82]">{campaign.latestReview.feedback || campaign.latestReview.decision}</dd>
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
      {(status === 'active' || status === 'funded' || status === 'expired' || status === 'closed') &&
        <CampaignLifecyclePanel campaign={current} onClosed={setClosed} />}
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
    <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
      <header className="border-b border-[#DCE5EB] bg-white">
        <div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
          <Link to="/admin" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link>
          <AccountLinks />
        </div>
      </header>
      <main className="page-container py-10 sm:py-14">
        <Link to={id ? `${queuePath}?status=${selected}` : '/admin'} className="mb-4 inline-flex text-sm font-bold text-[#047857] hover:underline">
          {id ? '← Back to campaigns' : '← Back to administrator account'}
        </Link>
        <h1 className="text-3xl font-bold tracking-tight">{id ? 'Campaign details' : 'Campaigns'}</h1>
        <section className="mt-6 rounded-3xl border border-[#DCE5EB] bg-white p-5 sm:p-7">
          {!id && <div className="mb-4">
            <label htmlFor="admin-campaign-status" className="text-sm font-semibold">Status</label>
            <select id="admin-campaign-status" value={selected} onChange={event => setSearch({ status: event.target.value })}
              className="mt-2 block min-h-11 rounded-md border border-[#768278] bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-[#166F52]">
              {adminStatuses.map(status => <option key={status} value={status}>{campaignStatusLabels[status]}</option>)}
            </select>
          </div>}
          {!id && location.state?.decisionMessage && <p role="status" className="mb-5 rounded-xl bg-[#ECFDF5] p-4 text-sm text-[#065F46]">{location.state.decisionMessage}</p>}
          {!current && <p role="status" className="text-sm text-[#526B82]">Loading campaign review…</p>}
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
            <ul className="divide-y divide-[#E3EAF0]">
              {current.queue.map(campaign => (
                <li key={campaign._id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <h2 className="break-words font-bold">{campaign.title}</h2>
                    <p className="mt-1 text-sm text-[#526B82]">
                      {campaign.businessId?.officialName ?? 'Business unavailable'} · {campaignStatusLabels[campaign.status]}
                      {selected === 'pending_review' && ` · Version ${campaign.version}`}
                      {campaign.submittedAt && ` · ${formatCampaignDate(campaign.submittedAt)}`}
                      {selected === 'active' && campaign.endsAt && ` · Deadline ${formatCampaignDate(campaign.endsAt)} Dhaka`}
                    </p>
                  </div>
                  <Link to={`${queuePath}/${campaign._id}?status=${selected}`} aria-label={`${selected === 'pending_review' ? 'Review' : 'View'} ${campaign.title}`} className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-sm font-bold text-[#047857]">{selected === 'pending_review' ? 'Review' : 'View'}</Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-[#526B82]">{selected === 'pending_review' ? 'No campaigns are waiting for review.' : 'No campaigns have this status.'}</p>)}
        </section>
      </main>
    </div>
  );
}
