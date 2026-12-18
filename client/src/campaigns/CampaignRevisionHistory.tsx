import { useEffect, useState } from 'react';
import { getCampaignRevision, getCampaignRevisions } from '../api/campaigns';
import type { Campaign, CampaignRevision, CampaignRevisionSummary } from '../api/types';
import { campaignErrorMessage, formatCampaignDate, formatRevisionValue, revisionFieldLabels } from './campaign-display';

const actionClass = 'min-h-11 text-left font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus';

function RevisionSnapshot({ id, version }: { id: string; version: number }) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<{ request: number; snapshot?: CampaignRevision['snapshot']; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    getCampaignRevision(id, version, controller.signal).then(({ snapshot }) => {
      if (!controller.signal.aborted) setResult({ request, snapshot });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setResult({ request, error: campaignErrorMessage(cause) });
    });
    return () => controller.abort();
  }, [id, version, request]);

  const current = result?.request === request ? result : undefined;
  const snapshot = current?.snapshot;
  const fields = Object.keys(revisionFieldLabels) as (keyof CampaignRevision['snapshot'])[];
  return (
    <div className="mb-2 rounded-md bg-canvas px-4 py-3 text-sm">
      <h4 className="font-semibold">Version {version} submitted values</h4>
      {!current && <p role="status" className="mt-2 text-muted">Loading version {version}…</p>}
      {current?.error && <div className="mt-2">
        <p role="alert" className="text-error-text">{current.error}</p>
        <button type="button" className={actionClass} onClick={() => setRequest(value => value + 1)}>Retry version {version}</button>
      </div>}
      {snapshot && <dl className="mt-3 divide-y divide-divider">
        {fields.filter(field => Object.hasOwn(snapshot, field)).map(field => <div key={field} className="grid gap-1 py-2 sm:grid-cols-[minmax(8rem,1fr)_minmax(0,2fr)] sm:gap-4">
          <dt className="font-semibold">{revisionFieldLabels[field]}</dt>
          <dd className="whitespace-pre-wrap wrap-anywhere text-muted tabular-nums">{formatRevisionValue(field, snapshot[field])}</dd>
        </div>)}
      </dl>}
    </div>
  );
}

export default function CampaignRevisionHistory({ campaign }: { campaign: Campaign }) {
  const { _id: id, version, status } = campaign;
  const [request, setRequest] = useState(0);
  const key = `${id}:${version}:${status}:${request}`;
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const [result, setResult] = useState<{ key: string; revisions?: CampaignRevisionSummary[]; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    getCampaignRevisions(id, controller.signal).then(revisions => {
      if (!controller.signal.aborted) setResult({ key, revisions });
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setResult({ key, error: campaignErrorMessage(cause) });
    });
    return () => controller.abort();
  }, [id, key]);

  const current = result?.key === key ? result : undefined;
  return (
    <section className="mt-8 border-t border-divider pt-5 text-ink" aria-labelledby="submission-history">
      <h2 id="submission-history" className="text-xl font-semibold">Submission history</h2>
      {!current && <p role="status" className="mt-3 text-sm text-muted">Loading submission history…</p>}
      {current?.error && <div className="mt-3 text-sm">
        <p role="alert" className="text-error-text">{current.error}</p>
        <button type="button" className={actionClass} onClick={() => setRequest(value => value + 1)}>Retry submission history</button>
      </div>}
      {current?.revisions?.length === 0 && <p className="mt-3 text-sm text-muted">This campaign has no submitted versions yet.</p>}
      {current?.revisions && current.revisions.length > 0 && <ol className="mt-2 divide-y divide-divider">
        {current.revisions.map(revision => {
          const { review, submittedAt, snapshotAvailable, version } = revision;
          const outcome = review?.decision === 'approved' ? 'Approved' : review?.decision === 'rejected' ? 'Rejected' : 'Awaiting review';
          const expanded = openVersion === version;
          return <li key={version} className="py-3 text-sm">
            <h3 className="font-semibold">Version {version} <span className="font-normal text-muted">· {outcome}</span></h3>
            {submittedAt && <p className="mt-1 text-muted">Submitted <time dateTime={submittedAt}>{formatCampaignDate(submittedAt)}</time></p>}
            {review?.reviewedAt && <p className="mt-1 text-muted">Reviewed <time dateTime={review.reviewedAt}>{formatCampaignDate(review.reviewedAt)}</time></p>}
            {review?.feedback && <p className="mt-2 whitespace-pre-wrap wrap-anywhere"><strong>Review feedback</strong>{' '}{review.feedback}</p>}
            {snapshotAvailable ? <>
              <button type="button" className={actionClass} aria-expanded={expanded} aria-controls={`revision-${version}`} onClick={() => setOpenVersion(expanded ? null : version)}>
                {expanded ? 'Hide' : 'View'} version {version} submission
              </button>
              <div id={`revision-${version}`} hidden={!expanded}>
                {expanded && <RevisionSnapshot id={id} version={version} />}
              </div>
            </> : <p className="mt-2 text-muted">The saved submission is unavailable.</p>}
          </li>;
        })}
      </ol>}
    </section>
  );
}
