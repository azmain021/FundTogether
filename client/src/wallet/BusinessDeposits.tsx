import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { createRequestId } from '../api/request-id';
import { formatTaka } from './format-taka';

type Deposit = { _id: string; businessName?: string; amount: number; reason: string; status: 'pending' | 'approved' | 'rejected'; decisionReason?: string; createdAt: string };
type DepositPage = { items: Deposit[]; hasNext: boolean };
const inputClass = 'w-full rounded-lg border border-divider bg-white px-3 py-2 text-sm';

export default function BusinessDeposits({ admin = false, onChange }: { admin?: boolean; onChange?: () => void }) {
  const [data, setData] = useState<DepositPage>();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(admin ? 'pending' : '');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [decision, setDecision] = useState<{ deposit: Deposit; status: 'approved' | 'rejected' }>();
  const [decisionReason, setDecisionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [key, setKey] = useState(createRequestId);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (decision && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [decision]);
  const route = admin ? '/admin/deposits' : '/business/deposits';
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    if (status) query.set('status', status);
    apiRequest<DepositPage>(`${route}?${query}`, { signal: controller.signal }).then(setData)
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load deposits.'); });
    return () => controller.abort();
  }, [route, page, status, refresh]);
  async function submit() {
    setBusy(true); setError(''); setMessage('');
    try {
      if (admin && decision) {
        await apiRequest(`${route}/${decision.deposit._id}/decision`, { method: 'POST', body: { decision: decision.status, reason: decisionReason } });
        setDecision(undefined); setDecisionReason(''); setMessage('Deposit decision recorded.');
      } else {
        await apiRequest(route, { method: 'POST', body: { amount: Number(amount), reason, idempotencyKey: key } });
        setKey(createRequestId()); setAmount(''); setReason(''); setMessage('Deposit request submitted for administrator review.');
      }
      setRefresh(value => value + 1); onChange?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the deposit.'); }
    finally { setBusy(false); }
  }
  return <section className="workspace-card mt-5 min-w-0" aria-label="Simulated business deposits">
    <h2 className="text-lg font-bold">Simulated business deposits</h2>
    <p className="mt-1 text-sm text-muted">Virtual external funding for business repayment obligations. The amounts represent simulated income.</p>
    {!admin && <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <label className="text-sm font-semibold">Amount (virtual taka)<input className={inputClass} type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1" required value={amount} onChange={event => setAmount(event.target.value)} /></label>
      <label className="text-sm font-semibold">Reason<input className={inputClass} maxLength={1000} required value={reason} onChange={event => setReason(event.target.value)} /></label>
      <button className="capital-button sm:col-span-2 sm:justify-self-start" disabled={busy || !Number.isSafeInteger(Number(amount)) || Number(amount) < 1 || !reason.trim()} type="submit">Request simulated deposit</button>
    </form>}
    <div className="mt-5 flex flex-wrap items-center gap-3"><label className="text-sm font-semibold">Status <select className="rounded-lg border border-divider bg-white px-3 py-2" value={status} onChange={event => { setStatus(event.target.value); setPage(1); setData(undefined); }}><option value="">All</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label><button type="button" className="capital-button" onClick={() => setRefresh(value => value + 1)}>Refresh</button></div>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
    {!data && !error && <p role="status" className="mt-3 text-sm text-muted">Loading deposits…</p>}
    {data?.items.length === 0 && <p className="mt-3 text-sm text-muted">No deposits match this status.</p>}
    <ul className="mt-3 divide-y divide-divider">{data?.items.map(deposit => <li className="py-3" key={deposit._id}>
      <div className="flex flex-wrap justify-between gap-2"><strong>{formatTaka(deposit.amount)}</strong><span className="capitalize text-sm font-semibold">{deposit.status}</span></div>
      {admin && <p className="font-semibold">{deposit.businessName ?? 'Business'}</p>}
      <p className="break-words text-sm">{deposit.reason}</p><p className="text-xs text-muted">{new Date(deposit.createdAt).toLocaleDateString('en-BD')}</p>
      {deposit.decisionReason && <p className="break-words text-sm text-muted">Decision reason: {deposit.decisionReason}</p>}
      {admin && deposit.status === 'pending' && <div className="mt-2 flex gap-2"><button className="capital-button" type="button" onClick={() => setDecision({ deposit, status: 'approved' })}>Approve</button><button className="capital-button" type="button" onClick={() => setDecision({ deposit, status: 'rejected' })}>Reject</button></div>}
    </li>)}</ul>
    {decision && <dialog ref={dialog} aria-label="Confirm deposit decision" onCancel={event => { event.preventDefault(); if (!busy) { setDecision(undefined); setDecisionReason(''); } }} className="m-auto max-h-[90vh] w-[min(92vw,32rem)] overflow-y-auto rounded-xl border border-divider bg-white p-5 text-ink shadow-xl backdrop:bg-ink/50"><form onSubmit={event => { event.preventDefault(); void submit(); }}>
      <h3 className="font-bold">Confirm {decision.status === 'approved' ? 'approval' : 'rejection'} of {formatTaka(decision.deposit.amount)}</h3>
      <label className="mt-2 block text-sm font-semibold">Decision reason<input required maxLength={1000} className={inputClass} value={decisionReason} onChange={event => setDecisionReason(event.target.value)} /></label>
      <div className="mt-3 flex gap-2"><button className="capital-button" type="submit" disabled={busy || !decisionReason.trim()}>Confirm decision</button><button type="button" className="capital-button" onClick={() => { setDecision(undefined); setDecisionReason(''); }}>Cancel</button></div>
    </form></dialog>}
    <div className="mt-3 flex items-center justify-between text-sm"><button type="button" disabled={page === 1} className="capital-button" onClick={() => { setPage(value => value - 1); setData(undefined); }}>Previous</button><span>Page {page}</span><button type="button" disabled={!data?.hasNext} className="capital-button" onClick={() => { setPage(value => value + 1); setData(undefined); }}>Next</button></div>
  </section>;
}
