import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { AuditEvent, AuditPage } from '../api/audit';
import { auditLabel } from './audit-label';

const dateTime = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'medium' });
const pageButton = 'rounded-xl border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#047857] disabled:opacity-50';

function reviewLink(event: AuditEvent) {
  if (event.entityType === 'campaign') return `/admin/campaigns/${event.entityId}`;
  const applicationId = event.entityType === 'business_application' ? event.entityId : event.applicationId;
  return applicationId ? `/admin/applications/${applicationId}` : undefined;
}

export default function AuditEventList({ load, onPageChange }: {
  load: (signal: AbortSignal) => Promise<AuditPage>;
  onPageChange: (page: number) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; attempt: number; page?: AuditPage; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(page => {
      if (!controller.signal.aborted) setResult({ load, attempt, page });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ load, attempt, error: error instanceof Error ? error.message : 'Could not load audit events.' });
    });
    return () => controller.abort();
  }, [attempt, load]);

  const current = result?.load === load && result.attempt === attempt ? result : undefined;
  if (!current) return <p role="status" className="py-3 text-sm text-[#526B82]">Loading audit events…</p>;
  if (!current.page) return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
    {current.error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-bold underline">Try again</button>
  </p>;

  const { items, page, hasNext } = current.page;
  return <>
    {!items.length && <p className="py-3 text-sm text-[#526B82]">No audit events match this view.</p>}
    <ul className="divide-y divide-[#DCE5EB]">
      {items.map(event => {
        const href = reviewLink(event);
        return <li key={event._id}>
        <details className="py-4">
          <summary className="cursor-pointer rounded-lg px-2 py-2 text-[#102A43] hover:bg-[#F6F9FB] focus-visible:outline-[#047857]">
            <span className="font-semibold">{auditLabel(event.action)}</span>
            <span className="ml-2 text-sm text-[#526B82]">{auditLabel(event.entityType)} · <time dateTime={event.createdAt}>{dateTime.format(new Date(event.createdAt))}</time></span>
          </summary>
          <div className="px-2 pb-2 pt-3 text-sm">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div><dt className="font-semibold">Actor</dt><dd className="break-all text-[#526B82]">{auditLabel(event.actorRole)}{event.actorId ? ` · ${event.actorId}` : ''}</dd></div>
              <div><dt className="font-semibold">Target</dt><dd className="break-all text-[#526B82]">{auditLabel(event.entityType)} · {event.entityId}</dd></div>
              {event.reason && <div className="sm:col-span-2"><dt className="font-semibold">Reason</dt><dd className="text-[#526B82]">{event.reason}</dd></div>}
            </dl>
            {href && <Link to={href} className="mt-3 inline-block font-semibold text-[#047857] hover:underline">Open review record</Link>}
            {event.changes && <div className="mt-4 overflow-x-auto rounded-xl border border-[#DCE5EB]">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Changed fields</caption>
                <thead className="bg-[#F1F5F9]"><tr><th scope="col" className="px-3 py-2">Field</th><th scope="col" className="px-3 py-2">Before</th><th scope="col" className="px-3 py-2">After</th></tr></thead>
                <tbody>{Object.entries(event.changes).map(([field, change]) => <tr key={field} className="border-t border-[#DCE5EB]">
                  <th scope="row" className="px-3 py-2 font-medium">{auditLabel(field)}</th>
                  <td className="px-3 py-2">{typeof change.before === 'string' ? auditLabel(change.before) : change.before ?? '—'}</td>
                  <td className="px-3 py-2">{typeof change.after === 'string' ? auditLabel(change.after) : change.after}</td>
                </tr>)}</tbody>
              </table>
            </div>}
          </div>
        </details>
      </li>;
      })}
    </ul>
    {(page > 1 || hasNext) && <nav aria-label="Audit pages" className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#DCE5EB] pt-4 text-sm">
      <button type="button" disabled={page === 1} onClick={() => onPageChange(page - 1)} className={pageButton}>Previous</button>
      <span>Page {page}</span>
      <button type="button" disabled={!hasNext} onClick={() => onPageChange(page + 1)} className={pageButton}>Next</button>
    </nav>}
  </>;
}
