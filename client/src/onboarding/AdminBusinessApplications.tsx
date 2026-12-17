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
import AccountLinks from '../auth/AccountLinks';
import AuditRecordTabs from '../audit/AuditRecordTabs';
import { documentLabel, statusLabel } from './document-options';

const queuePath = '/admin/applications';
const dateTime = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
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

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

// # Application review queue
function Queue({ items, total }: { items: ApplicationQueueItem[]; total: number }) {
  return items.length ? (
    <ul className="divide-y divide-[#E3EAF0]">
      {items.map(item => {
        const businessName = typeof item.businessId === 'object' ? item.businessId?.officialName : 'Business';
        return <li key={item._id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <h2 className="font-bold">{businessName || 'Business application'}</h2>
            <p className="mt-1 text-sm text-[#526B82]">Round {item.round} · {statusLabel(item.status)} · {dateTime.format(new Date(item.submittedAt))}</p>
          </div>
          <Link to={`${queuePath}/${item._id}`} className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-sm font-bold text-[#047857]">Review</Link>
        </li>;
      })}
      <li className="pt-4 text-xs text-[#829AB1]">{total} matching application{total === 1 ? '' : 's'}</li>
    </ul>
  ) : <p className="text-sm text-[#526B82]">No applications match this selection.</p>;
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

  return <article className="rounded-2xl border border-[#DCE5EB] p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="font-bold">{documentLabel(document.type)}</h3>
        <p className="mt-1 text-xs text-[#526B82]">{document.originalName} · {(document.sizeBytes / 1024 / 1024).toFixed(2)} MB · {statusLabel(document.status)}</p>
      </div>
      <a href={documentDownloadUrl(document._id)} className="text-sm font-bold text-[#047857] underline">Download document</a>
    </div>
    <iframe title={`Preview of ${document.originalName}`} src={documentPreviewUrl(document._id)} className="mt-4 h-[32rem] w-full rounded-xl border border-[#DCE5EB] bg-[#F8FAFC]" />
    {document.reviews.length > 0 && <details className="mt-4 rounded-xl bg-[#F8FAFC] p-3">
      <summary className="cursor-pointer text-sm font-semibold">Review history ({document.reviews.length})</summary>
      <ul className="mt-3 space-y-3 text-xs">
        {document.reviews.map(review => <li key={review._id}>
          <p className="font-semibold">{statusLabel(review.decision)} · {dateTime.format(new Date(review.createdAt))}</p>
          {review.note && <p className="mt-1 whitespace-pre-wrap text-[#526B82]">{review.note}</p>}
        </li>)}
      </ul>
    </details>}
    {document.isCurrent && <form onSubmit={submit} className="mt-5 grid gap-3 border-t border-[#E3EAF0] pt-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
      <label className="text-sm font-semibold">Decision
        <select value={decision} onChange={event => setDecision(event.target.value as typeof decision)} disabled={busy} className="mt-2 block w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2">
          <option value="accepted">Accept</option>
          <option value="replacement_requested">Request replacement</option>
          <option value="rejected">Reject</option>
        </select>
      </label>
      <label className="text-sm font-semibold">Reviewer note {decision !== 'accepted' && '(required)'}
        <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={2000} required={decision !== 'accepted'} rows={2} disabled={busy} className="mt-2 block w-full rounded-xl border border-[#CBD5E1] px-3 py-2" />
      </label>
      <button disabled={busy} className="rounded-xl bg-[#047857] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Save review'}</button>
      {error && <p role="alert" className="text-sm text-red-800 sm:col-span-3">{error}</p>}
    </form>}
  </article>;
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

  return <section className="mt-6 rounded-3xl border border-[#DCE5EB] bg-white p-5 sm:p-7">
    {loading && <p role="status" className="mt-5 text-sm text-[#526B82]">Loading application…</p>}
    {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-3 font-bold underline">Try again</button></p>}
    {notice && <p role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    {data && <AuditRecordTabs target={{ type: 'business_application', id, label: 'Business application' }}
      documents={data.documents.map(document => ({ type: 'document', id: document._id, label: documentLabel(document.type) }))}>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div><h2 className="text-2xl font-bold">{String(profile.officialName ?? 'Business application')}</h2><p className="mt-2 text-sm text-[#526B82]">Round {data.application.round} · Submitted {dateTime.format(new Date(data.application.submittedAt))}</p></div>
        <span className="rounded-full bg-[#ECFDF5] px-3 py-2 text-xs font-bold text-[#047857]">{statusLabel(data.application.status)}</span>
      </div>
      <section className="mt-6">
        <h3 className="text-lg font-bold">Business profile submitted</h3>
        <dl className="mt-3 grid gap-3 rounded-2xl bg-[#F8FAFC] p-4 text-sm sm:grid-cols-2">
          {displayFields.map(([key, label]) => <div key={key}><dt className="text-xs text-[#829AB1]">{label}</dt><dd className="mt-1 break-words font-semibold">{String(profile[key] ?? '—')}</dd></div>)}
          <div className="sm:col-span-2"><dt className="text-xs text-[#829AB1]">Operating history</dt><dd className="mt-1 whitespace-pre-wrap">{String(profile.operatingHistory ?? '—')}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-[#829AB1]">Description</dt><dd className="mt-1 whitespace-pre-wrap">{String(profile.description ?? '—')}</dd></div>
        </dl>
      </section>
      <section className="mt-7">
        <h3 className="text-lg font-bold">Verification documents</h3>
        <div className="mt-3 grid gap-4">{data.documents.map(document => <DocumentReviewCard key={document._id} document={document} onComplete={() => load()} />)}</div>
      </section>
      {awaitingDecision && <section className="mt-7 border-t border-[#E3EAF0] pt-6">
        <h3 className="text-lg font-bold">Application decision</h3>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={busy || !flagged} onClick={() => void requestChanges()} className="rounded-xl border border-amber-300 px-4 py-3 text-sm font-bold text-amber-900 disabled:opacity-50">Request changes</button>
          {!flagged && <p className="self-center text-xs text-[#829AB1]">To request changes, first flag at least one document for replacement or rejection.</p>}
        </div>
        <form onSubmit={submitDecision} className="mt-5 grid gap-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
          <label className="text-sm font-semibold">Decision
            <select value={decision} onChange={event => setDecision(event.target.value === 'rejected' ? 'rejected' : 'approved')} disabled={busy} className="mt-2 block w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5">
              <option value="approved">Approve business</option><option value="rejected">Reject business</option>
            </select>
          </label>
          <label className="text-sm font-semibold">Reason {decision === 'rejected' && '(required)'}
            <textarea value={reason} onChange={event => setReason(event.target.value)} rows={2} maxLength={2000} required={decision === 'rejected'} disabled={busy} className="mt-2 block w-full rounded-xl border border-[#CBD5E1] px-3 py-2" />
          </label>
          <button disabled={busy} className="rounded-xl bg-[#047857] px-5 py-3 text-sm font-bold text-white disabled:opacity-60">{busy ? 'Saving…' : decision === 'approved' ? 'Approve' : 'Reject'}</button>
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
  const [status, setStatus] = useState('');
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

  return <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
    <header className="border-b border-[#DCE5EB] bg-white"><div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
      <Link to="/admin" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link><AccountLinks />
    </div></header>
    <main className="page-container py-10 sm:py-14">
      <Link to={id ? queuePath : '/admin'} className="mb-4 inline-flex text-sm font-bold text-[#047857] hover:underline">
        {id ? '← Back to application queue' : '← Back to administrator account'}
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">{id ? 'Review business application' : 'Business application review queue'}</h1>
      {!id && <a href="/admin/profile-changes" className="mt-3 inline-flex text-sm font-semibold text-[#047857] underline">Review profile change requests</a>}
      {!id && <section className="mt-6 rounded-3xl border border-[#DCE5EB] bg-white p-5 sm:p-7">
        {/* # Application queue filters */}
        <label className="mb-6 block text-sm font-semibold">Application status
          <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); setLoading(true); setError(''); }} className="mt-2 block rounded-xl border border-[#CBD5E1] bg-white px-3 py-2">
            <option value="">Awaiting review</option>
            {['submitted', 'under_review', 'changes_requested', 'approved', 'rejected'].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
        </label>
        {location.state?.decisionMessage && <p role="status" className="mb-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{location.state.decisionMessage}</p>}
        {loading && <p role="status" className="text-sm text-[#526B82]">Loading applications…</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => { setLoading(true); setRetry(value => value + 1); }} className="ml-3 font-bold underline">Try again</button></p>}
        {!loading && !error && <Queue items={items} total={total} />}
        {!loading && !error && total > limit && <nav aria-label="Application pages" className="mt-6 flex items-center justify-between gap-4 border-t border-[#E3EAF0] pt-4 text-sm">
          <button disabled={page <= 1} onClick={() => { setPage(value => value - 1); setLoading(true); }} className="rounded-xl border border-[#CBD5E1] px-4 py-2 font-semibold disabled:opacity-50">Previous</button>
          <span>Page {page} of {Math.ceil(total / limit)}</span>
          <button disabled={page * limit >= total} onClick={() => { setPage(value => value + 1); setLoading(true); }} className="rounded-xl border border-[#CBD5E1] px-4 py-2 font-semibold disabled:opacity-50">Next</button>
        </nav>}
      </section>}
      {id && <ApplicationDetail key={id} id={id} />}
    </main>
  </div>;
}
