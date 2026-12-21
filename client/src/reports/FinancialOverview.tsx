import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { apiRequest } from '../api/client';
import { formatVirtualTaka } from './report-format';

type Row = { campaignId: string; investmentId?: string; title: string; installmentNumber: number; annualReturnRateBps: number; dueAt: string; maturityAt: string; principal: string; returns: string; total: string; paidPrincipal: string; paidReturns: string; status: string; paymentId?: string; defaultReason?: string };
export type FinancialActivity = { settledFunding: string; refundedPrincipal: string; recoveredPrincipal: string; actualReturns: string; approvedDeposits: string };
type Overview = { summary: { principal: string; expectedReturns: string; recoveredPrincipal: string; actualReturns: string; outstandingPrincipal: string; outstandingReturns: string; overdueAmount: string; upcomingAmount: string; paidInstallments: number; overdueInstallments: number };
  rows: Row[]; hasNext: boolean; balance?: string; activity?: FinancialActivity; campaigns: { _id: string; title: string; settlementStatus: string; settledAmount?: number; refundedAmount?: number }[] };
type Ledger = { items: { _id: string; type: string; amount: number; balanceAfter: number; reference?: string; createdAt: string }[]; hasNext: boolean };
const labels: Record<string, string> = { scheduled: 'Scheduled', due: 'Due', overdue: 'Overdue', defaulted: 'Defaulted', processing: 'Processing · fully reserved', paid: 'Paid' };
const activityLabels: Record<keyof FinancialActivity, string> = { settledFunding: 'Settled funding', refundedPrincipal: 'Refunded principal', recoveredPrincipal: 'Returned principal', actualReturns: 'Investment returns received', approvedDeposits: 'Approved simulated deposits' };
export function FinancialActivityStats({ activity }: { activity: FinancialActivity }) {
  return <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">{Object.entries(activity).map(([key, amount]) => <div className="rounded-lg border border-divider bg-white p-3" key={key}><dt className="text-sm text-muted">{activityLabels[key as keyof FinancialActivity]}</dt><dd className="mt-1 break-words font-bold">{formatVirtualTaka(amount)}</dd></div>)}</dl>;
}

// Repayment
export default function FinancialOverview({ role }: { role: 'investor' | 'business_owner' | 'admin' }) {
  const [data, setData] = useState<Overview>();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<{ row: Row; action: 'retry' | 'default' }>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [ledger, setLedger] = useState<Ledger>();
  const [ledgerPage, setLedgerPage] = useState(1);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (confirmation && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [confirmation]);
  const investor = role === 'investor';
  const admin = role === 'admin';
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    if (status) query.set('status', status);
    apiRequest<Overview>(`/financial/overview?${query}`, { signal: controller.signal }).then(setData)
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load financial data.'); });
    return () => controller.abort();
  }, [page, refresh, status]);
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    apiRequest<Ledger>(`/financial/ledger?page=${ledgerPage}`, { signal: controller.signal }).then(setLedger)
      .catch(() => { if (!controller.signal.aborted) setError('Unable to load financial ledger.'); });
    return () => controller.abort();
  }, [admin, ledgerPage, refresh]);
  async function confirm() {
    if (!confirmation?.row.paymentId) return;
    setBusy(true); setError('');
    try {
      await apiRequest(`/admin/repayments/${confirmation.row.paymentId}/${confirmation.action}`, { method: 'POST', body: confirmation.action === 'default' ? { reason } : {} });
      setConfirmation(undefined); setReason(''); setRefresh(value => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update repayment.'); }
    finally { setBusy(false); }
  }
  const summary = data?.summary;
  const stats = summary ? [
    ...(data?.balance !== undefined ? [['Available virtual business balance', data.balance]] : []),
    ['Settled investment principal', summary.principal], ['Expected returns', summary.expectedReturns], ['Actual returns received', summary.actualReturns],
    ['Recovered principal', summary.recoveredPrincipal], ['Outstanding principal', summary.outstandingPrincipal], ['Outstanding returns', summary.outstandingReturns],
    ['Upcoming payments', summary.upcomingAmount], ['Overdue payments', summary.overdueAmount],
  ] : [];
  return <section className="workspace-card mt-5 min-w-0" aria-label="Virtual repayment overview">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Virtual repayment overview</h2><div className="flex flex-wrap gap-2">{role === 'business_owner' && <Link className="capital-button" to="/business/wallet">Business account and ledger</Link>}<button className="capital-button" onClick={() => { setError(''); setRefresh(value => value + 1); }}>Refresh</button></div></div>
    <p className="mt-1 text-sm text-muted">Expected returns depend on available business funds. Recovered principal and refunds are separate from earned returns.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    {!data && !error && <p role="status" className="mt-3 text-sm text-muted">Loading repayments…</p>}
    {summary && <><dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">{stats.map(([label, value]) => <div className="rounded-lg border border-divider bg-white p-3" key={label}><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 break-words font-bold">{formatVirtualTaka(value)}</dd></div>)}</dl>
      <p className="mt-3 text-sm text-muted">{summary.paidInstallments} paid · {summary.overdueInstallments} overdue installments</p></>}
    {data?.activity && <><h3 className="mt-5 font-bold">Historical virtual funding activity</h3><FinancialActivityStats activity={data.activity} /></>}
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">Repayment installments</h3><label className="text-sm font-semibold">Status <select className="rounded-lg border border-divider px-3 py-2" value={status} onChange={event => { setStatus(event.target.value); setData(undefined); setPage(1); }}><option value="">All</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
    {data?.rows.length === 0 && <p className="mt-3 text-sm text-muted">No installments match this status.</p>}
    <ul className="mt-2 divide-y divide-divider">{data?.rows.map(row => <li key={`${row.campaignId}-${row.investmentId ?? ''}-${row.installmentNumber}`} className="py-3">
      <div className="flex flex-wrap justify-between gap-2"><Link className="font-semibold text-primary" to={investor ? `/investor/receipts/${row.investmentId}` : `/${admin ? 'admin' : 'business'}/campaigns/${row.campaignId}`}>{row.title}</Link><span className="text-sm font-semibold">{labels[row.status] ?? row.status}</span></div>
      <p className="mt-1 text-sm text-muted">Installment {row.installmentNumber} · {row.dueAt?.slice(0, 10)} · {row.annualReturnRateBps / 100}% annual simple return · Maturity {row.maturityAt?.slice(0, 10)}</p>
      <p className="text-sm">{formatVirtualTaka(row.total)} due ({formatVirtualTaka(row.principal)} principal, {formatVirtualTaka(row.returns)} return). Credited {formatVirtualTaka(row.paidPrincipal)} principal and {formatVirtualTaka(row.paidReturns)} return.</p>
      {row.defaultReason && <p className="mt-1 break-words text-sm text-muted">Default reason: {row.defaultReason}</p>}
      {admin && row.paymentId && ['overdue', 'defaulted'].includes(row.status) && <div className="mt-2 flex gap-2"><button className="capital-button" onClick={() => setConfirmation({ row, action: 'retry' })}>Retry</button>{row.status !== 'defaulted' && <button className="capital-button" onClick={() => setConfirmation({ row, action: 'default' })}>Classify default</button>}</div>}
    </li>)}</ul>
    {confirmation && <dialog ref={dialog} aria-label="Confirm repayment action" onCancel={event => { event.preventDefault(); if (!busy) { setConfirmation(undefined); setReason(''); } }} className="m-auto max-h-[90vh] w-[min(92vw,32rem)] overflow-y-auto rounded-xl border border-divider bg-white p-5 text-ink shadow-xl backdrop:bg-ink/50"><form onSubmit={event => { event.preventDefault(); void confirm(); }}><h3 className="font-bold">Confirm {confirmation.action === 'retry' ? 'repayment retry' : 'default classification'}</h3><p className="text-sm">{confirmation.row.title} · {formatVirtualTaka(confirmation.row.total)}</p>
      {confirmation.action === 'default' && <label className="mt-2 block text-sm">Reason<input className="block w-full rounded-lg border border-divider p-2" required maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /></label>}
      <div className="mt-3 flex gap-2"><button className="capital-button" disabled={busy || confirmation.action === 'default' && !reason.trim()}>Confirm</button><button type="button" className="capital-button" disabled={busy} onClick={() => { setConfirmation(undefined); setReason(''); }}>Cancel</button></div></form></dialog>}
    {data && <div className="mt-3 flex justify-between gap-3"><button className="capital-button" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><span className="text-sm">Page {page}</span><button className="capital-button" disabled={!data.hasNext} onClick={() => setPage(value => value + 1)}>Next</button></div>}
    {!investor && Boolean(data?.campaigns.length) && <><h3 className="mt-5 font-bold">Recent funding and refunds</h3><ul className="mt-2 divide-y divide-divider">{data?.campaigns.map(campaign => <li className="py-2 text-sm" key={campaign._id}><Link className="font-semibold text-primary" to={`/${admin ? 'admin' : 'business'}/campaigns/${campaign._id}`}>{campaign.title}</Link><p className="capitalize text-muted">{campaign.settlementStatus.replaceAll('_', ' ')} · {formatVirtualTaka(String(campaign.settledAmount ?? 0))} settled · {formatVirtualTaka(String(campaign.refundedAmount ?? 0))} refunded</p></li>)}</ul></>}
    {admin && <><h3 className="mt-5 font-bold">Virtual transaction records</h3><div className="mt-3 overflow-x-auto" role="region" aria-label="Administrative ledger" tabIndex={0}><table className="w-full min-w-[750px] text-left text-sm"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Amount</th><th>Balance after</th></tr></thead><tbody className="divide-y divide-divider">{ledger?.items.map(entry => <tr className="border-t border-divider" key={entry._id}><td className="py-2">{entry.createdAt.slice(0, 10)}</td><td>{entry.type.replaceAll('_', ' ')}</td><td>{entry.reference ?? entry._id}</td><td>{formatVirtualTaka(String(entry.amount))}</td><td>{formatVirtualTaka(String(entry.balanceAfter))}</td></tr>)}</tbody></table></div><div className="mt-3 flex justify-between"><button className="capital-button" disabled={ledgerPage === 1} onClick={() => setLedgerPage(p => p - 1)}>Previous</button><button className="capital-button" disabled={!ledger?.hasNext} onClick={() => setLedgerPage(p => p + 1)}>Next</button></div><Link to="/admin/audit-events" className="mt-3 block font-semibold text-primary">Financial audit records</Link></>}
  </section>;
}
