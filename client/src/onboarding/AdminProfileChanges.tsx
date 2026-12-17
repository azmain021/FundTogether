import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { documentDownloadUrl } from '../api/onboarding';
import { decideProfileChange, getPendingProfileChanges, profileContactLabels, replacementDownloadUrl, type PendingProfileChange } from '../api/profile-changes';
import AccountLinks from '../auth/AccountLinks';

const contactFields = Object.keys(profileContactLabels) as (keyof typeof profileContactLabels)[];

function RequestCard({ request, onDecided }: {
  request: PendingProfileChange;
  onDecided: (id: string, message: string) => void;
}) {
  const [showRejection, setShowRejection] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState<'approved' | 'rejected'>();
  const [error, setError] = useState('');

  async function submitDecision(decision: 'approved' | 'rejected') {
    if (saving) return;
    if (decision === 'rejected' && !reason.trim()) {
      setError('Enter a reason for rejecting this request.');
      return;
    }
    setSaving(decision);
    setError('');
    try {
      await decideProfileChange(request.businessId, request.id, decision, decision === 'rejected' ? reason.trim() : undefined);
      onDecided(request.id, decision === 'approved'
        ? `Changes for ${request.businessName} were approved and applied.`
        : `The request from ${request.businessName} was rejected.`);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Could not save your decision.');
    } finally {
      setSaving(undefined);
    }
  }

  function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitDecision('rejected');
  }

  return (
    <section className="rounded-2xl border border-[#DCE5EB] bg-white p-6" aria-labelledby={`request-${request.id}`}>
      <h2 id={`request-${request.id}`} className="text-xl font-bold">{request.businessName}</h2>
      <p className="mt-1 text-sm text-[#526B82]">Requested {new Date(request.requestedAt).toLocaleString()}</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {contactFields.filter(field => request.proposed[field] !== undefined).map(field => (
          <div key={field} className="rounded-xl bg-[#F6F9FB] p-4 text-sm">
            <dt className="font-semibold">{profileContactLabels[field]}</dt>
            <dd className="mt-2 break-words text-[#526B82]">Current · {request.current[field]}</dd>
            <dd className="mt-1 break-words">Proposed · {request.proposed[field]}</dd>
          </div>
        ))}
      </dl>
      {request.replacement && <p className="mt-4 flex flex-wrap gap-x-4 gap-y-2 break-all text-sm">
        <a className="font-semibold text-[#047857] underline" href={documentDownloadUrl(request.replacement.replacesId)}>Download current document</a>
        <a className="font-semibold text-[#047857] underline" href={replacementDownloadUrl(request.businessId, request.id)}>Download proposed file ({request.replacement.originalName})</a>
      </p>}
      <div className="mt-5 border-t border-[#DCE5EB] pt-4" aria-busy={Boolean(saving)}>
        {showRejection ? <form onSubmit={reject}>
          <fieldset disabled={Boolean(saving)}>
            <label className="block text-sm font-semibold">
              Reason for rejection
              <textarea value={reason} onChange={event => setReason(event.target.value)} rows={3} required maxLength={2000} className="mt-1 block w-full rounded-lg border border-[#CBD5E1] p-2" />
            </label>
            <p className="mt-2 text-sm text-[#526B82]">The business owner will see this reason in their profile.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="submit" className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{saving ? 'Rejecting…' : 'Confirm rejection'}</button>
              <button type="button" onClick={() => { setShowRejection(false); setReason(''); setError(''); }} className="rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-semibold">Cancel</button>
            </div>
          </fieldset>
        </form> : <div className="flex flex-wrap gap-3">
          <button type="button" disabled={Boolean(saving)} onClick={() => void submitDecision('approved')} className="rounded-lg bg-[#047857] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{saving ? 'Approving…' : 'Approve changes'}</button>
          <button type="button" disabled={Boolean(saving)} onClick={() => { setShowRejection(true); setError(''); }} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-bold text-red-700 disabled:opacity-60">Reject request</button>
        </div>}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}

export default function AdminProfileChanges() {
  const [requests, setRequests] = useState<PendingProfileChange[]>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getPendingProfileChanges(controller.signal)
      .then(items => { if (!controller.signal.aborted) setRequests(items); })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load requests.');
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
      <header className="border-b border-[#DCE5EB] bg-white">
        <div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
          <Link to="/" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link>
          <AccountLinks />
        </div>
      </header>
      <main className="page-container space-y-5 py-10">
        <Link to="/admin" className="text-sm font-bold text-[#047857] hover:underline">← Back to administrator account</Link>
        <h1 className="text-3xl font-bold">Profile change requests</h1>
        {message && <p className="text-sm font-semibold text-[#047857]" role="status">{message}</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!requests && !error && <p role="status" className="text-sm">Loading requests…</p>}
        {requests?.length === 0 && <p className="text-sm text-[#526B82]">No pending profile changes.</p>}
        {requests?.map(request => <RequestCard key={request.id} request={request} onDecided={(id, result) => {
          setRequests(current => current?.filter(item => item.id !== id));
          setMessage(result);
        }} />)}
      </main>
    </div>
  );
}
