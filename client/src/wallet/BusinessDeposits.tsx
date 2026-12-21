import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client';
import { createRequestId } from '../api/request-id';
import { formatTaka } from './format-taka';

type Deposit = { _id: string; businessName?: string; amount: number; reason: string; status: 'pending' | 'approved' | 'rejected'; decisionReason?: string; createdAt: string };
type DepositPage = { items: Deposit[]; hasNext: boolean };
const inputClass = 'w-full rounded-lg border border-divider bg-white px-3 py-2 text-sm';

// Banking
export default function BusinessDeposits({ admin = false, withdrawal = false, balance, onChange }: { admin?: boolean; withdrawal?: boolean; balance?: number; onChange?: () => void }) {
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
  const kind = withdrawal ? 'withdrawal' : 'deposit';
  const title = `Simulated business ${kind}s`;
  const route = `/${admin ? 'admin' : 'business'}/${kind}s`;
  const maxAmount = withdrawal ? balance ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    if (status) query.set('status', status);
    apiRequest<DepositPage>(`${route}?${query}`, { signal: controller.signal }).then(setData)
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : `Could not load ${kind}s.`); });
    return () => controller.abort();
  }, [route, page, status, refresh, kind]);
  // Requests
  async function submit() {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      // Approval
      if (admin && decision) {
        await apiRequest(`${route}/${decision.deposit._id}/decision`, { method: 'POST', body: { decision: decision.status, reason: decisionReason } });
        setDecision(undefined); setDecisionReason(''); setMessage(`${withdrawal ? 'Withdrawal' : 'Deposit'} decision recorded.`);
      } else {
        await apiRequest(route, { method: 'POST', body: { amount: Number(amount), reason, idempotencyKey: key } });
        setKey(createRequestId()); setAmount(''); setReason(''); setMessage(`${withdrawal ? 'Withdrawal' : 'Deposit'} request submitted for administrator review.`);
        setPage(1); setStatus('');
      }
      setRefresh(value => value + 1); onChange?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : `Could not save the ${kind}.`); }
    finally { setBusy(false); }
  }
  return <section className="workspace-card mt-5 min-w-0" aria-label={title}>
    <h2 className="text-lg font-bold">{title}</h2>
    <p className="mt-1 text-sm text-muted">{withdrawal ? 'Request virtual funds for business expenses. The balance is debited only after administrator approval.' : 'Virtual external funding for business repayment obligations. The amounts represent simulated income.'}</p>
    {!admin && <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <label className="text-sm font-semibold">Amount (virtual taka)<input className={inputClass} type="number" min="1" max={maxAmount} step="1" required disabled={busy || maxAmount === 0} value={amount} onChange={event => { setAmount(event.target.value); setKey(createRequestId()); }} /></label>
      <label className="text-sm font-semibold">Reason<input className={inputClass} maxLength={1000} required disabled={busy} value={reason} onChange={event => { setReason(event.target.value); setKey(createRequestId()); }} /></label>
      {withdrawal && balance !== undefined && <p className="text-sm text-muted sm:col-span-2">Available virtual balance: {formatTaka(balance)}</p>}
      {Number(amount) > maxAmount && <p role="alert" className="text-sm text-red-700 sm:col-span-2">Amount exceeds the available virtual balance.</p>}
      <button className="capital-button sm:col-span-2 sm:justify-self-start" disabled={busy || !Number.isSafeInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > maxAmount || !reason.trim()} type="submit">{busy ? 'Submitting...' : `Request simulated ${kind}`}</button>
    </form>}
    <div className="mt-5 flex flex-wrap items-center gap-3"><label className="text-sm font-semibold">Status <select className="rounded-lg border border-divider bg-white px-3 py-2" value={status} onChange={event => { setStatus(event.target.value); setPage(1); setData(undefined); }}><option value="">All</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label><button type="button" className="capital-button" onClick={() => { setError(''); setRefresh(value => value + 1); onChange?.(); }}>Refresh</button></div>
    {error && !decision && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
    {!data && !error && <p role="status" className="mt-3 text-sm text-muted">Loading {kind}s…</p>}
    {data?.items.length === 0 && <p className="mt-3 text-sm text-muted">No {kind}s match this status.</p>}
    <ul className="mt-3 divide-y divide-divider">{data?.items.map(deposit => <li className="py-3" key={deposit._id}>
      <div className="flex flex-wrap justify-between gap-2"><strong>{formatTaka(deposit.amount)}</strong><span className="capitalize text-sm font-semibold">{deposit.status}</span></div>
      {admin && <p className="font-semibold">{deposit.businessName ?? 'Business'}</p>}
      <p className="break-words text-sm">{deposit.reason}</p><p className="text-xs text-muted">{new Date(deposit.createdAt).toLocaleDateString('en-BD')}</p>
      {deposit.decisionReason && <p className="break-words text-sm text-muted">Decision reason: {deposit.decisionReason}</p>}
      {admin && deposit.status === 'pending' && <div className="mt-2 flex gap-2"><button className="capital-button" type="button" onClick={() => { setError(''); setDecision({ deposit, status: 'approved' }); }}>Approve</button><button className="capital-button" type="button" onClick={() => { setError(''); setDecision({ deposit, status: 'rejected' }); }}>Reject</button></div>}
    </li>)}</ul>
    {decision && <dialog ref={dialog} aria-label={`Confirm ${kind} decision`} onCancel={event => { event.preventDefault(); if (!busy) { setDecision(undefined); setDecisionReason(''); } }} className="m-auto max-h-[90vh] w-[min(92vw,32rem)] overflow-y-auto rounded-xl border border-divider bg-white p-5 text-ink shadow-xl backdrop:bg-ink/50"><form onSubmit={event => { event.preventDefault(); void submit(); }}>
      <h3 className="font-bold">Confirm {decision.status === 'approved' ? 'approval' : 'rejection'} of {formatTaka(decision.deposit.amount)}</h3>
      <label className="mt-2 block text-sm font-semibold">Decision reason<input required maxLength={1000} className={inputClass} value={decisionReason} onChange={event => setDecisionReason(event.target.value)} /></label>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-3 flex gap-2"><button className="capital-button" type="submit" disabled={busy || !decisionReason.trim()}>Confirm decision</button><button type="button" className="capital-button" disabled={busy} onClick={() => { setDecision(undefined); setDecisionReason(''); setError(''); }}>Cancel</button></div>
    </form></dialog>}
    <div className="mt-3 flex items-center justify-between text-sm"><button type="button" disabled={page === 1} className="capital-button" onClick={() => { setPage(value => value - 1); setData(undefined); }}>Previous</button><span>Page {page}</span><button type="button" disabled={!data?.hasNext} className="capital-button" onClick={() => { setPage(value => value + 1); setData(undefined); }}>Next</button></div>
  </section>;
}
