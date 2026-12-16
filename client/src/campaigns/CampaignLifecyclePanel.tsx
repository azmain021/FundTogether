import { useEffect, useId, useRef, useState } from 'react';
import { closeCampaign, getCampaignTimeline } from '../api/campaigns';
import type { Campaign, CampaignLifecycleEvent } from '../api/types';
import { campaignErrorMessage, campaignStatusLabels, formatCampaignDate, fundingPercent, useSecondsUntil } from './campaign-display';
import CampaignDeadline from './CampaignDeadline';

const actors = { admin: 'Administrator', business_owner: 'Business owner', system: 'Automatic' };
const button = 'min-h-11 rounded-md border border-[#768278] px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#166F52] disabled:opacity-60';

export default function CampaignLifecyclePanel({ campaign, onClosed }: { campaign: Campaign; onClosed: (campaign: Campaign) => void }) {
  const heading = useId();
  const confirmation = useId();
  const closedStatus = useRef<HTMLParagraphElement>(null);
  const { _id: id, status } = campaign;
  const [retry, setRetry] = useState(0);
  const key = `${id}:${status}:${retry}`;
  const [result, setResult] = useState<{ key: string; events?: CampaignLifecycleEvent[]; error?: string }>();
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState('');
  const [closedHere, setClosedHere] = useState(false);
  const seconds = useSecondsUntil(status === 'active' ? campaign.endsAt : undefined);
  const canClose = status === 'funded' || status === 'expired' || (status === 'active' && seconds === 0);

  useEffect(() => {
    if (closedHere) closedStatus.current?.focus();
  }, [closedHere]);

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
      setClosedHere(true);
      onClosed(closed);
    } catch (cause) {
      setCloseError(campaignErrorMessage(cause));
    } finally {
      setClosing(false);
    }
  }

  const current = result?.key === key ? result : undefined;
  return (
    <section aria-labelledby={heading} className="mt-6 border-t border-[#D8DED6] pt-5 text-[#192923]">
      <h2 id={heading} className="text-xl font-semibold">Lifecycle history</h2>
      <p className="mt-2 text-sm text-[#485751]">{fundingPercent(campaign.totalUnits, campaign.remainingUnits)}% funded
        {campaign.endsAt && status === 'active' && <> · <CampaignDeadline deadline={campaign.endsAt} seconds={seconds} /></>}
      </p>
      {!current && <p role="status" className="mt-3 text-sm text-[#485751]">Loading lifecycle history…</p>}
      {current?.error && <div className="mt-3 text-sm">
        <p role="alert" className="text-[#A52C28]">{current.error}</p>
        <button type="button" className={button} onClick={() => setRetry(value => value + 1)}>Retry history</button>
      </div>}
      {current?.events?.length === 0 && <p className="mt-3 text-sm text-[#485751]">There are no saved lifecycle events yet.</p>}
      {current?.events && current.events.length > 0 && <ol className="mt-3 divide-y divide-[#D8DED6]">
        {current.events.map(event => <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
          <span className="font-semibold">{event.to === 'active' ? 'Published' : campaignStatusLabels[event.to]}</span>
          <span className="text-[#485751]"><time dateTime={event.at}>{formatCampaignDate(event.at)}</time> · {actors[event.actorRole]}</span>
        </li>)}
      </ol>}
      {closedHere && <p ref={closedStatus} tabIndex={-1} role="status" className="mt-3 text-sm font-semibold text-[#216246]">Campaign closed.</p>}
      {canClose && <div className="mt-4">
        <button type="button" className={button} aria-expanded={confirming} aria-controls={confirmation} disabled={closing}
          onClick={() => { setConfirming(value => !value); setCloseError(''); }}>Close campaign</button>
        <div className="mt-3" hidden={!confirming} id={confirmation}>
          <p className="mb-3 text-sm">Close this campaign permanently? Investors keep their units and receipts.</p>
          <button type="button" className={button} disabled={closing} onClick={() => void close()}>{closing ? 'Closing…' : 'Confirm close'}</button>
          {closeError && <p role="alert" className="mt-2 text-sm text-[#A52C28]">{closeError}</p>}
        </div>
      </div>}
    </section>
  );
}
