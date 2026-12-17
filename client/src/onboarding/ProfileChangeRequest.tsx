import { useEffect, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router';
import { ApiError } from '../api/client';
import { documentDownloadUrl, listBusinessDocuments, type StoredDocument } from '../api/onboarding';
import { profileContactLabels, requestProfileChange, type ProfileChange } from '../api/profile-changes';
import { documentLabel } from './document-options';

const contactFields = Object.keys(profileContactLabels) as (keyof typeof profileContactLabels)[];
const inputStyle = 'mt-1.5 w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-[#102A43]';

export default function ProfileChangeRequest({ businessId, change, reviewStatusError, onChange }: {
  businessId: string;
  change: ProfileChange | null;
  reviewStatusError: string;
  onChange: (change: ProfileChange) => void;
}) {
  const [documents, setDocuments] = useState<StoredDocument[]>();
  const [editing, setEditing] = useState(false);
  const [replacementId, setReplacementId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { hash } = useLocation();

  useEffect(() => {
    if (hash === '#verification-details') document.getElementById('verification-details')?.scrollIntoView();
  }, [hash]);

  useEffect(() => {
    const controller = new AbortController();
    listBusinessDocuments(businessId, controller.signal)
      .then(items => {
        if (!controller.signal.aborted) setDocuments(items.filter(document => document.isCurrent));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load verification details.');
      });
    return () => controller.abort();
  }, [businessId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !replacementId || change?.status === 'pending') return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError('');
    try {
      onChange(await requestProfileChange(businessId, form));
      setEditing(false);
      setReplacementId('');
    } catch (cause: unknown) {
      setError(cause instanceof ApiError && cause.details.length
        ? cause.details.join(' ')
        : cause instanceof Error ? cause.message : 'Could not submit the request.');
    } finally {
      setSaving(false);
    }
  }

  const pendingReplacement = change?.status === 'pending' ? change.replacement : undefined;
  return (
    <section id="verification-details" className="mt-6 scroll-mt-6 rounded-[24px] border border-[#DCE5EB] bg-white p-6 sm:p-9" aria-labelledby="verification-heading">
      <h2 id="verification-heading" className="text-2xl font-bold">Verification details</h2>
      {!documents && !error && <p className="mt-4 text-sm" role="status">Loading verification documents…</p>}
      {documents && <div className="mt-5">
        <h3 className="font-semibold">Current documents</h3>
        {documents.length ? <ul className="mt-2 space-y-2 text-sm">
          {documents.map(document => <li key={document._id} className="break-words">
            <span className="text-[#526B82]">{documentLabel(document.type)} · </span>
            <a className="font-semibold text-[#047857] underline" href={documentDownloadUrl(document._id)}>{document.originalName}</a>
            {pendingReplacement?.replacesId === document._id && <span className="ml-2 font-medium text-amber-800">({pendingReplacement.originalName} · awaiting review)</span>}
          </li>)}
        </ul> : <p className="mt-2 text-sm text-[#526B82]">No verification documents on file.</p>}
      </div>}
      {change && change.status !== 'pending' && <div className="mt-5 rounded-xl border border-[#DCE5EB] bg-[#F8FAFC] p-4 text-sm" role="status">
        <p className="font-semibold">{change.status === 'approved' ? 'Latest change request approved' : 'Latest change request declined'}</p>
        <ul className="mt-2 space-y-1">
          {contactFields.map(field => change.proposed[field] !== undefined && <li key={field}>{profileContactLabels[field]} · {change.proposed[field]}</li>)}
          {change.replacement && <li>Replacement document · {change.replacement.originalName}</li>}
        </ul>
        {change.reason && <p className="mt-2 whitespace-pre-wrap">{change.reason}</p>}
      </div>}
      {!!documents?.length && change?.status !== 'pending' && !editing && <button type="button" onClick={() => setEditing(true)} className="mt-5 rounded-xl border border-[#047857] px-4 py-2 text-sm font-bold text-[#047857]">Replace a document</button>}
      {editing && documents && change?.status !== 'pending' && <form onSubmit={submit} aria-busy={saving} className="mt-5 border-t border-[#DCE5EB] pt-5">
        <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 font-semibold">Document replacement</legend>
          <label className="block text-sm font-semibold">
            Document to replace
            <select name="replacesId" required value={replacementId} onChange={event => setReplacementId(event.target.value)} className={inputStyle}>
              <option value="">Select a document</option>
              {documents.map(document => <option value={document._id} key={document._id}>{documentLabel(document.type)} · {document.originalName}</option>)}
            </select>
          </label>
          {replacementId && <label className="block text-sm font-semibold">
            Replacement file
            <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required className={inputStyle} />
            <span className="mt-1 block text-xs font-normal text-[#526B82]">PDF, JPEG or PNG, up to 5 MB.</span>
          </label>}
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button type="submit" className="rounded-xl bg-[#047857] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{saving ? 'Submitting…' : 'Submit for review'}</button>
            <button type="button" onClick={() => { setEditing(false); setReplacementId(''); setError(''); }} className="px-4 py-2 text-sm font-semibold">Cancel</button>
          </div>
        </fieldset>
      </form>}
      {reviewStatusError && <p role="alert" className="mt-4 text-sm text-red-700">{reviewStatusError}</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
    </section>
  );
}
