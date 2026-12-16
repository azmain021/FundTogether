import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getPortfolio } from '../api/portfolio';
import { investmentStatementUrl, listInvestments, type InvestmentHistory } from '../api/investments';
import { getTransactions } from '../api/wallet';
import type { PortfolioResponse } from '../api/portfolio';
import type { WalletLedger, WalletTransaction } from '../api/wallet';
import AccountLinks from '../auth/AccountLinks';
import { formatTaka } from '../wallet/format-taka';

const dateFormat = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short' });

export default function InvestmentHistoryPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InvestmentHistory>();
  const [portfolio, setPortfolio] = useState<PortfolioResponse>();
  const [error, setError] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerType, setLedgerType] = useState<WalletTransaction['type'] | ''>('');
  const [ledger, setLedger] = useState<WalletLedger>();
  const [ledgerError, setLedgerError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    listInvestments({ from: from || undefined, to: to || undefined, campaignId: campaignId || undefined, page }, controller.signal)
      .then(setData).catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load investment history.'); });
    return () => controller.abort();
  }, [from, to, campaignId, page]);

  useEffect(() => {
    const controller = new AbortController();
    getPortfolio(controller.signal).then(setPortfolio).catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getTransactions(ledgerPage, ledgerType, controller.signal).then(setLedger)
      .catch((cause: unknown) => { if (!controller.signal.aborted) setLedgerError(cause instanceof Error ? cause.message : 'Could not load wallet transactions.'); });
    return () => controller.abort();
  }, [ledgerPage, ledgerType]);

  function updateFilters(update: () => void) {
    update();
    setPage(1);
    setError('');
  }

  return <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
    <header className="border-b border-[#DCE5EB] bg-white"><div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
      <Link to="/" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link><AccountLinks />
    </div></header>
    <main className="page-container py-10">
      <Link to="/investor" className="text-sm font-semibold text-[#047857]">Back to investor account</Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-bold">Investment history</h1><p className="mt-2 text-sm text-[#526B82]">Your purchases and virtual wallet ledger. Transactions are simulated.</p></div>
        <a href={investmentStatementUrl({ from: from || undefined, to: to || undefined, campaignId: campaignId || undefined })} className="rounded-lg bg-[#047857] px-4 py-2.5 text-sm font-bold text-white">Download CSV</a>
      </div>

      <section className="mt-6 rounded-2xl border border-[#DCE5EB] bg-white p-5">
        <h2 className="font-bold">Filter purchases</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold">From<input type="date" value={from} onChange={event => updateFilters(() => setFrom(event.target.value))} className="mt-2 block h-11 w-full rounded-lg border border-[#D9E2EC] px-3 font-normal" /></label>
          <label className="text-sm font-semibold">To<input type="date" value={to} onChange={event => updateFilters(() => setTo(event.target.value))} className="mt-2 block h-11 w-full rounded-lg border border-[#D9E2EC] px-3 font-normal" /></label>
          <label className="text-sm font-semibold">Campaign<select value={campaignId} onChange={event => updateFilters(() => setCampaignId(event.target.value))} className="mt-2 block h-11 w-full rounded-lg border border-[#D9E2EC] bg-white px-3 font-normal"><option value="">All campaigns</option>{portfolio?.holdings.map(holding => <option key={holding.campaignId} value={holding.campaignId}>{holding.title}</option>)}</select></label>
          <button type="button" onClick={() => updateFilters(() => { setFrom(''); setTo(''); setCampaignId(''); })} className="self-end rounded-lg border border-[#D9E2EC] px-4 py-2.5 text-sm font-bold">Clear filters</button>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-[#DCE5EB] bg-white p-5">
        <h2 className="text-xl font-bold">Purchases</h2>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {!data && !error && <p role="status" className="mt-4 text-sm text-[#627D98]">Loading purchases…</p>}
        {data && data.items.length === 0 && <p className="py-8 text-sm text-[#627D98]">No purchases match these filters.</p>}
        {data && data.items.length > 0 && <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-[#E8EEF2] text-xs uppercase tracking-wide text-[#627D98]"><tr><th className="px-3 py-3">Date</th><th className="px-3 py-3">Campaign</th><th className="px-3 py-3">Units</th><th className="px-3 py-3">Unit price</th><th className="px-3 py-3">Total</th><th className="px-3 py-3">Receipt</th></tr></thead>
          <tbody className="divide-y divide-[#E8EEF2]">{data.items.map(item => <tr key={item._id}>
            <td className="px-3 py-4">{dateFormat.format(new Date(item.createdAt))}</td><td className="px-3 py-4">{item.campaign ? <Link className="font-semibold text-[#047857] hover:underline" to={`/campaigns/${item.campaign._id}`}>{item.campaign.title}</Link> : 'Campaign unavailable'}</td>
            <td className="px-3 py-4">{item.units}</td><td className="px-3 py-4">{formatTaka(item.unitPriceAtPurchase)}</td><td className="px-3 py-4 font-semibold">{formatTaka(item.totalCost)}</td><td className="px-3 py-4"><Link className="font-semibold text-[#047857] hover:underline" to={`/investor/receipts/${item._id}`}>View receipt</Link></td>
          </tr>)}</tbody></table></div>}
        {data && data.total > data.pageSize && <div className="mt-4 flex items-center justify-between border-t border-[#E8EEF2] pt-4 text-sm"><button disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-40">Previous</button><span>Page {data.page} · {data.total} purchases</span><button disabled={!data.hasNext} onClick={() => setPage(value => value + 1)} className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-40">Next</button></div>}
      </section>

      <section className="mt-6 rounded-2xl border border-[#DCE5EB] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Wallet transactions</h2><p className="mt-1 text-sm text-[#627D98]">Credits and debits in your virtual wallet.</p></div>
          <select aria-label="Filter transaction type" value={ledgerType} onChange={event => { setLedgerType(event.target.value as typeof ledgerType); setLedgerPage(1); }} className="rounded-lg border border-[#D9E2EC] bg-white px-3 py-2 text-sm"><option value="">All transactions</option><option value="starter_credit">Starter credits</option><option value="investment_debit">Investment debits</option></select>
        </div>
        {ledgerError && <p role="alert" className="mt-4 text-sm text-red-700">{ledgerError}</p>}
        {ledger && <><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="border-b border-[#E8EEF2] text-xs uppercase tracking-wide text-[#627D98]"><tr><th className="px-3 py-3">Date</th><th className="px-3 py-3">Type</th><th className="px-3 py-3">Amount</th><th className="px-3 py-3">Balance after</th></tr></thead><tbody className="divide-y divide-[#E8EEF2]">{ledger.transactions.map(tx => <tr key={tx._id}><td className="px-3 py-4">{dateFormat.format(new Date(tx.createdAt))}</td><td className="px-3 py-4 capitalize">{tx.type.replaceAll('_', ' ')}</td><td className="px-3 py-4">{formatTaka(tx.amount)}</td><td className="px-3 py-4">{formatTaka(tx.balanceAfter)}</td></tr>)}</tbody></table></div>
          <div className="mt-4 flex items-center justify-between border-t border-[#E8EEF2] pt-4 text-sm"><button disabled={ledgerPage <= 1} onClick={() => setLedgerPage(value => value - 1)} className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-40">Previous</button><span>Page {ledger.page}</span><button disabled={!ledger.hasNext} onClick={() => setLedgerPage(value => value + 1)} className="rounded-lg border px-4 py-2 font-semibold disabled:opacity-40">Next</button></div></>}
      </section>
    </main>
  </div>;
}
