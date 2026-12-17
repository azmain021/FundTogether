import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import {
  decideBusinessApplication,
  documentDownloadUrl,
  documentPreviewUrl,
  getAdminApplication,
  getApplicationQueue,
  requestApplicationChanges,
  reviewBusinessDocument,
  type AdminApplicationDetails,
  type ApplicationQueueItem,
} from '../api/onboarding';
import SiteHeader from '../layout/SiteHeader';
import AuditRecordTabs from '../audit/AuditRecordTabs';
import { documentLabel, statusLabel } from './document-options';
import { reportLabel } from '../reports/report-format';

const queuePath = '/admin/applications';
const dateTime = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
// Document rows share one column template so the desktop header lines up with every row.
const documentColumns = 'gap-3 px-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)] lg:gap-5';
const documentForm = 'grid items-start gap-3 sm:grid-cols-[11rem_minmax(0,1fr)_6rem] sm:items-end lg:items-start';
const documentLabelClass = 'grid min-w-0 content-start gap-1.5 text-sm font-semibold';
const displayFields = [
  ['officialName', 'Business name'],
  ['businessType', 'Business type'],
  ['sector', 'Sector'],
  ['size', 'Business size'],
  ['establishedYear', 'Established'],
  ['employeeCount', 'Employees'],
  ['division', 'Division'],
  ['district', 'District'],
  ['address', 'Address'],
  ['businessEmail', 'Business email'],
  ['contactPhone', 'Contact phone'],
] as const;

// Stored option codes such as sole_proprietorship read as words.
const codedFields = new Set(['businessType', 'sector', 'size']);
function profileValue(key: string, value: unknown) {
  if (value === undefined || value === null || value === '') return '—';
  return codedFields.has(key) ? reportLabel(String(value)) : String(value);
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

// # Application review queue
function Queue({ items, total }: { items: ApplicationQueueItem[]; total: number }) {
  return items.length ? (
    <ul className="divide-y divide-divider">
      {items.map(item => {
        const businessName = typeof item.businessId === 'object' ? item.businessId?.officialName : 'Business';
        return <li key={item._id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <h2 className="font-bold">{businessName || 'Business application'}</h2>
            <p className="mt-1 text-sm text-muted">Round {item.round} · {statusLabel(item.status)} · {dateTime.format(new Date(item.submittedAt))}</p>
          </div>
          <Link to={`${queuePath}/${item._id}`} className="rounded-xl border border-divider px-4 py-2 text-sm font-bold text-primary">{['submitted', 'under_review'].includes(item.status) ? 'Review' : 'View'}</Link>
        </li>;
      })}
      <li className="pt-4 text-xs text-muted">{total} matching application{total === 1 ? '' : 's'}</li>
    </ul>
  ) : <p className="text-sm text-muted">No applications match this selection.</p>;
}

// # Document review
function DocumentReviewCard({
  document,
  onComplete,
}: {
  document: AdminApplicationDetails['documents'][number];
  onComplete: () => Promise<void>;
}) {
  const [decision, setDecision] = useState<'accepted' | 'replacement_requested' | 'rejected'>('accepted');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await reviewBusinessDocument(document._id, { decision, note: note.trim() || undefined });
      await onComplete();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  const label = documentLabel(document.type);
  const noteRequired = decision !== 'accepted';

  return <li className={`grid py-4 ${documentColumns}`}>
    <div className="min-w-0">
      <h4 className="font-bold leading-snug">{label}</h4>
      <p className="mt-0.5 text-xs text-muted wrap-anywhere">{document.originalName} · {(document.sizeBytes / 1024 / 1024).toFixed(2)} MB · {statusLabel(document.status)}</p>
      <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm">
        <a href={documentPreviewUrl(document._id)} target="_blank" rel="noopener noreferrer" className="capital-link inline-block py-1">
          Preview<span className="sr-only"> {label} (opens in a new tab)</span>
        </a>
        <a href={documentDownloadUrl(document._id)} className="capital-link inline-block py-1">
          Download<span className="sr-only"> {label}</span>
        </a>
      </p>
      {document.reviews.length > 0 && <details className="mt-1 text-xs">
        <summary className="cursor-pointer py-1 font-semibold text-muted hover:text-ink">Review history ({document.reviews.length})</summary>
        <ul className="mt-2 space-y-2 border-l border-divider pl-3">
          {document.reviews.map(review => <li key={review._id}>
            <p className="font-semibold">{statusLabel(review.decision)} · {dateTime.format(new Date(review.createdAt))}</p>
            {review.note && <p className="mt-0.5 whitespace-pre-wrap text-muted">{review.note}</p>}
          </li>)}
        </ul>
      </details>}
    </div>
    {document.isCurrent ? <form onSubmit={submit} className={documentForm}>
      <label className={documentLabelClass}>
        <span className="lg:sr-only">Decision</span>
        <select value={decision} onChange={event => setDecision(event.target.value as typeof decision)} disabled={busy} className="capital-field capital-select text-sm">
          <option value="accepted">Accept</option>
          <option value="replacement_requested">Request replacement</option>
          <option value="rejected">Reject</option>
        </select>
      </label>
      <label className={documentLabelClass}>
        <span className="lg:sr-only">Reviewer note{noteRequired && ' (required)'}</span>
        <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={2000} required={noteRequired} rows={1} disabled={busy}
          placeholder={noteRequired ? 'Required: tell the owner what to fix' : 'Optional'} className="capital-field resize-y text-sm" />
      </label>
      <button type="submit" disabled={busy} className="capital-button justify-self-end bg-primary text-sm text-white hover:bg-ink hover:text-white sm:justify-self-stretch">{busy ? 'Saving…' : 'Save'}</button>
      {error && <p role="alert" className="text-sm text-error-text sm:col-span-3">{error}</p>}
    </form> : <p className="text-sm text-muted">Earlier version · no review needed</p>}
  </li>;
}

function ApplicationDetail({ id }: { id: string }) {
  const navigate = useNavigate();
  const [data, setData] = useState<AdminApplicationDetails>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await getAdminApplication(id, signal);
      if (!signal?.aborted) {
        setData(next);
        setError('');
      }
    } catch (cause) {
      if (!signal?.aborted) setError(messageOf(cause));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    getAdminApplication(id, controller.signal).then(next => {
      if (!controller.signal.aborted) {
        setData(next);
        setError('');
      }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(messageOf(cause));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [id]);

  // # Request document corrections
  async function requestChanges() {
    if (busy || !data) return;
    setBusy(true);
    setError('');
    try {
      await requestApplicationChanges(id);
      setNotice('Changes requested. The owner can now replace flagged documents.');
      await load();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  // # Business approval and rejection
  async function submitDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !data) return;
    setBusy(true);
    setError('');
    try {
      await decideBusinessApplication(id, { decision, reason: reason.trim() || undefined });
      void navigate(queuePath, { replace: true, state: { decisionMessage: decision === 'approved' ? 'Business approved.' : 'Business rejected.' } });
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  const profile = data?.business ?? {};
  const flagged = data?.documents.some(document => document.isCurrent && ['replacement_requested', 'rejected'].includes(document.status));
  const awaitingDecision = data && ['submitted', 'under_review'].includes(data.application.status);

  return <section className="mt-4 workspace-card">
    {loading && <p role="status" className="mt-5 text-sm text-muted">Loading application…</p>}
    {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-3 font-bold underline">Try again</button></p>}
    {notice && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    {data && <AuditRecordTabs target={{ type: 'business_application', id, label: 'Business application' }}
      documents={data.documents.map(document => ({ type: 'document', id: document._id, label: documentLabel(document.type) }))}>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div><h2 className="text-2xl font-bold">{String(profile.officialName ?? 'Business application')}</h2><p className="mt-2 text-sm text-muted">Round {data.application.round} · Submitted {dateTime.format(new Date(data.application.submittedAt))}</p></div>
        <span className="rounded-full bg-capital-quiet px-3 py-2 text-xs font-bold text-primary">{statusLabel(data.application.status)}</span>
      </div>
      <section className="mt-6">
        <h3 className="text-lg font-bold">Business profile submitted</h3>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-divider p-4 text-sm lg:grid-cols-4">
          {displayFields.map(([key, label]) => <div key={key} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 break-words font-semibold">{profileValue(key, profile[key])}</dd></div>)}
          <div className="col-span-2"><dt className="text-xs text-muted">Operating history</dt><dd className="mt-1 whitespace-pre-wrap">{String(profile.operatingHistory ?? '—')}</dd></div>
          <div className="col-span-2"><dt className="text-xs text-muted">Description</dt><dd className="mt-1 whitespace-pre-wrap">{String(profile.description ?? '—')}</dd></div>
        </dl>
      </section>
      <section className="mt-7">
        <h3 className="text-lg font-bold">Verification documents</h3>
        <div className="mt-3 overflow-hidden rounded-xl border border-divider">
          <div aria-hidden="true" className={`hidden border-b border-divider bg-canvas py-2 text-xs font-semibold text-muted lg:grid ${documentColumns}`}>
            <span>Document</span>
            <span className={documentForm}><span>Decision</span><span>Reviewer note</span><span /></span>
          </div>
          <ul className="divide-y divide-divider">{data.documents.map(document => <DocumentReviewCard key={document._id} document={document} onComplete={() => load()} />)}</ul>
        </div>
      </section>
      {awaitingDecision && <section className="mt-7" aria-labelledby="application-decision">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h3 id="application-decision" className="text-lg font-bold">Application decision</h3>
          <button type="button" disabled={busy || !flagged} onClick={() => void requestChanges()} aria-describedby={flagged ? undefined : 'request-changes-hint'}
            className="capital-button border-amber-300 text-sm text-amber-900 hover:border-amber-500 hover:bg-amber-50 hover:text-amber-950">Request changes</button>
        </div>
        {!flagged && <p id="request-changes-hint" className="mt-1 text-xs text-muted">To request changes, first flag at least one document for replacement or rejection.</p>}
        <form onSubmit={submitDecision} className="mt-3 grid items-end gap-3 rounded-xl border border-divider p-4 sm:grid-cols-[minmax(8rem,13rem)_minmax(0,1fr)_auto]">
          <label className={documentLabelClass}>Decision
            <select value={decision} onChange={event => setDecision(event.target.value === 'rejected' ? 'rejected' : 'approved')} disabled={busy} className="capital-field capital-select text-sm">
              <option value="approved">Approve business</option><option value="rejected">Reject business</option>
            </select>
          </label>
          <label className={documentLabelClass}>
            <span>Reason{decision === 'rejected' && ' (required)'}</span>
            <textarea value={reason} onChange={event => setReason(event.target.value)} rows={1} maxLength={2000} required={decision === 'rejected'} disabled={busy}
              placeholder={decision === 'rejected' ? 'Explain why the business is rejected' : 'Optional'} className="capital-field resize-y text-sm" />
          </label>
          <button type="submit" disabled={busy} className="capital-button justify-self-end bg-primary text-sm text-white hover:bg-ink hover:text-white sm:justify-self-stretch">{busy ? 'Saving…' : decision === 'approved' ? 'Approve' : 'Reject'}</button>
        </form>
      </section>}
    </AuditRecordTabs>}
  </section>;
}

export default function AdminBusinessApplications() {
  const { id } = useParams();
  const location = useLocation();
  const [items, setItems] = useState<ApplicationQueueItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(!id);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(() => new URLSearchParams(location.search).get('status') ?? '');
  const [limit, setLimit] = useState(20);

  useEffect(() => {
    if (id) return;
    const controller = new AbortController();
    getApplicationQueue(controller.signal, page, status).then(result => {
      if (!controller.signal.aborted) {
        setItems(result.items);
        setTotal(result.total);
        setLimit(result.limit);
        setError('');
      }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(messageOf(cause));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [id, retry, page, status]);

  return <div className="min-h-screen bg-canvas text-ink">
    <SiteHeader />
    <main id="main-content" tabIndex={-1} className="page-container workspace-page">
      {id && <Link to={queuePath} className="workspace-back">Business applications</Link>}
      <h1 className="dashboard-title">{id ? 'Review business application' : 'Business applications'}</h1>
      {!id && <a href="/admin/profile-changes" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline">Review profile change requests</a>}
      {!id && <section className="mt-4 workspace-card">
        {/* # Application queue filters */}
        <label className="mb-6 block text-sm font-semibold">Application status
          <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); setLoading(true); setError(''); }} className="capital-field capital-select mt-2 max-w-xs text-sm">
            <option value="">Awaiting review</option>
            <option value="all">All statuses</option>
            {['submitted', 'under_review', 'changes_requested', 'approved', 'rejected'].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
        </label>
        {location.state?.decisionMessage && <p role="status" className="mb-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{location.state.decisionMessage}</p>}
        {loading && <p role="status" className="text-sm text-muted">Loading applications…</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => { setLoading(true); setRetry(value => value + 1); }} className="ml-3 font-bold underline">Try again</button></p>}
        {!loading && !error && <Queue items={items} total={total} />}
        {!loading && !error && total > limit && <nav aria-label="Application pages" className="mt-6 flex items-center justify-between gap-4 border-t border-divider pt-4 text-sm">
          <button disabled={page <= 1} onClick={() => { setPage(value => value - 1); setLoading(true); }} className="rounded-xl border border-divider px-4 py-2 font-semibold disabled:opacity-50">Previous</button>
          <span>Page {page} of {Math.ceil(total / limit)}</span>
          <button disabled={page * limit >= total} onClick={() => { setPage(value => value + 1); setLoading(true); }} className="rounded-xl border border-divider px-4 py-2 font-semibold disabled:opacity-50">Next</button>
        </nav>}
      </section>}
      {id && <ApplicationDetail key={id} id={id} />}
    </main>
  </div>;
}
