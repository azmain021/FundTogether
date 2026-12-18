import { useEffect, useId, useRef, useState } from 'react';
import { cancelCampaign, closeCampaign, getCampaign, getCampaignTimeline } from '../api/campaigns';
import type { Campaign, CampaignLifecycleEvent } from '../api/types';
import { campaignErrorMessage, campaignStatusLabels, formatCampaignDate, fundingPercent, useSecondsUntil } from './campaign-display';
import CampaignDeadline from './CampaignDeadline';
import CampaignSettlementPanel from './CampaignSettlementPanel';
import CampaignRepaymentStatus from './CampaignRepaymentStatus';

const actors = { admin: 'Administrator', business_owner: 'Business owner', system: 'Automatic' };
const button = 'min-h-11 rounded-md border border-capital-control px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-60';

export default function CampaignLifecyclePanel({ campaign, onClosed, admin = false }: { campaign: Campaign; onClosed: (campaign: Campaign) => void; admin?: boolean }) {
  const heading = useId();
  const confirmation = useId();
  const closedStatus = useRef<HTMLParagraphElement>(null);
  const cancelledStatus = useRef<HTMLParagraphElement>(null);
  const { _id: id, status } = campaign;
  const [retry, setRetry] = useState(0);
  const key = `${id}:${status}:${retry}`;
  const [result, setResult] = useState<{ key: string; events?: CampaignLifecycleEvent[]; error?: string }>();
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState('');
  const [closedHere, setClosedHere] = useState(false);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelledHere, setCancelledHere] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const seconds = useSecondsUntil(status === 'active' ? campaign.endsAt : undefined);
  const repayment = campaign.financialModel === 'repayment';
  const canClose = repayment ? (campaign.settlementStatus === 'refunded' && (status === 'expired' || status === 'cancelled')) || (status === 'funded' && Boolean(campaign.repaymentsCompletedAt)) :
    status === 'funded' || status === 'expired' || (status === 'active' && seconds === 0);
  const canCancel = admin && repayment && status === 'active' && campaign.settlementStatus === 'escrow' && campaign.remainingUnits > 0 && seconds !== 0;

  useEffect(() => {
    if (closedHere) closedStatus.current?.focus();
  }, [closedHere]);

  useEffect(() => {
    if (cancelledHere) cancelledStatus.current?.focus();
  }, [cancelledHere]);

  useEffect(() => {
    const request = new AbortController();
    getCampaignTimeline(id, request.signal).then(events => {
      if (!request.signal.aborted) setResult({ key, events });
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setResult({ key, error: campaignErrorMessage(cause) });
    });
    return () => request.abort();
  }, [id, key]);

  async function close() {
    if (closing) return;
    setCloseError('');
    setClosing(true);
    try {
      const closed = await closeCampaign(id);
      setConfirming(false);
      setCancelledHere(false);
      setClosedHere(true);
      onClosed(closed);
    } catch (cause) {
      setCloseError(campaignErrorMessage(cause));
    } finally {
      setClosing(false);
    }
  }

  async function cancel() {
    if (cancelling || !reason.trim()) return;
    setCancelling(true);
    setCancelError('');
    try {
      onClosed(await cancelCampaign(id, reason.trim()));
      setCancelledHere(true);
    } catch (cause) {
      setCancelError(campaignErrorMessage(cause));
    } finally {
      setCancelling(false);
    }
  }

  async function refreshRefunds() {
    setRefreshing(true);
    setRefreshError('');
    try {
      onClosed(await getCampaign(id));
    } catch (cause) {
      setRefreshError(campaignErrorMessage(cause));
    } finally {
      setRefreshing(false);
    }
  }

  const current = result?.key === key ? result : undefined;
  return (
    <section aria-labelledby={heading} className="mt-6 border-t border-divider pt-5 text-ink">
      <h2 id={heading} className="text-xl font-semibold">Lifecycle history</h2>
      <CampaignSettlementPanel campaign={campaign} />
      {repayment && campaign.settlementStatus === 'settled' && <CampaignRepaymentStatus id={id} admin={admin} />}
      {campaign.settlementStatus === 'refund_pending' && <div className="mt-3 text-sm">
        <button type="button" className={button} disabled={refreshing} onClick={() => void refreshRefunds()}>{refreshing ? 'Refreshing…' : 'Refresh refund status'}</button>
        {refreshError && <p role="alert" className="mt-2 text-error-text">{refreshError}</p>}
      </div>}
      <p className="mt-2 text-sm text-muted">{fundingPercent(campaign.totalUnits, campaign.remainingUnits)}% {campaign.settlementStatus === 'refund_pending' || campaign.settlementStatus === 'refunded' ? 'originally funded' : 'funded'}
        {campaign.endsAt && status === 'active' && <> · <CampaignDeadline deadline={campaign.endsAt} seconds={seconds} /></>}
      </p>
      {!current && <p role="status" className="mt-3 text-sm text-muted">Loading lifecycle history…</p>}
      {current?.error && <div className="mt-3 text-sm">
        <p role="alert" className="text-error-text">{current.error}</p>
        <button type="button" className={button} onClick={() => setRetry(value => value + 1)}>Retry history</button>
      </div>}
      {current?.events?.length === 0 && <p className="mt-3 text-sm text-muted">There are no saved lifecycle events yet.</p>}
      {current?.events && current.events.length > 0 && <ol className="mt-3 divide-y divide-divider">
        {current.events.map(event => <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
          <span className="font-semibold">{event.to === 'active' ? 'Published' : campaignStatusLabels[event.to]}</span>
          <span className="text-muted"><time dateTime={event.at}>{formatCampaignDate(event.at)}</time> · {actors[event.actorRole]}</span>
        </li>)}
      </ol>}
      {closedHere && <p ref={closedStatus} tabIndex={-1} role="status" className="mt-3 text-sm font-semibold text-[#216246]">Campaign closed.</p>}
      {cancelledHere && <p ref={cancelledStatus} tabIndex={-1} role="status" className="mt-3 text-sm font-semibold text-primary">Campaign cancelled. {campaign.settlementStatus === 'refunded' ? 'All refunds completed.' : 'Refunds are processing.'}</p>}
      {canClose && <div className="mt-4">
        <button type="button" className={button} aria-expanded={confirming} aria-controls={confirmation} disabled={closing}
          onClick={() => { setConfirming(value => !value); setCloseError(''); }}>Close campaign</button>
        <div className="mt-3" hidden={!confirming} id={confirmation}>
          <p className="mb-3 text-sm">{repayment ? 'Close this campaign after completed refunds? Purchase receipts remain available.' : 'Close this campaign permanently? Investors keep their units and receipts.'}</p>
          <button type="button" className={button} disabled={closing} onClick={() => void close()}>{closing ? 'Closing…' : 'Confirm close'}</button>
          {closeError && <p role="alert" className="mt-2 text-sm text-error-text">{closeError}</p>}
        </div>
      </div>}
      {canCancel && <form className="mt-5 border-t border-divider pt-4" onSubmit={event => { event.preventDefault(); void cancel(); }}>
        <label className="block text-sm font-semibold">Cancellation reason<textarea className="capital-field mt-2 min-h-20" value={reason} onChange={event => setReason(event.target.value)} required maxLength={1000} /></label>
        <p className="mt-2 text-sm text-muted">Cancellation stops purchases and starts refunds of reserved virtual funds.</p>
        <button type="submit" className={`${button} mt-3`} disabled={cancelling || !reason.trim()}>{cancelling ? 'Cancelling…' : 'Cancel campaign and refund investors'}</button>
        {cancelError && <p role="alert" className="mt-2 text-sm text-error-text">{cancelError}</p>}
      </form>}
    </section>
  );
}
