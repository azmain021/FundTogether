import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { getInvestmentReceipt, type InvestmentReceiptDetails } from '../api/investments';
import AccountLinks from '../auth/AccountLinks';
import { formatTaka } from '../wallet/format-taka';

export default function InvestmentReceiptPage() {
  const { id = '' } = useParams();
  const [receipt, setReceipt] = useState<InvestmentReceiptDetails>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getInvestmentReceipt(id, controller.signal).then(setReceipt).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load this receipt.');
    });
    return () => controller.abort();
  }, [id]);

  return <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
    <header className="border-b border-[#DCE5EB] bg-white print:hidden"><div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3"><Link to="/" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link><AccountLinks /></div></header>
    <main className="page-container py-10 print:py-0">
      <Link to="/investor/history" className="text-sm font-semibold text-[#047857] print:hidden">Back to investment history</Link>
      {error && <p role="alert" className="mt-6 text-sm text-red-700">{error}</p>}
      {!receipt && !error && <p role="status" className="mt-6 text-sm text-[#627D98]">Loading receipt…</p>}
      {receipt && <article className="mx-auto mt-6 max-w-2xl rounded-2xl border border-[#DCE5EB] bg-white p-7 shadow-sm print:mt-0 print:max-w-none print:border-0 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8EEF2] pb-5"><div><p className="text-xs font-bold uppercase tracking-widest text-[#047857]">FundTogether · Simulated transaction</p><h1 className="mt-2 text-3xl font-bold">Investment receipt</h1><p className="mt-2 text-sm text-[#526B82]">{receipt.receiptNumber}</p></div><button onClick={() => window.print()} className="rounded-lg bg-[#047857] px-4 py-2 text-sm font-bold text-white print:hidden">Print / Save as PDF</button></div>
        <dl className="mt-6 grid gap-5 sm:grid-cols-2">
          <div><dt className="text-xs text-[#627D98]">Date</dt><dd className="mt-1 font-semibold">{new Date(receipt.createdAt).toLocaleString('en-BD')}</dd></div>
          <div><dt className="text-xs text-[#627D98]">Campaign</dt><dd className="mt-1 font-semibold">{receipt.campaign.title}</dd></div>
          <div><dt className="text-xs text-[#627D98]">Units purchased</dt><dd className="mt-1 font-semibold">{receipt.units.toLocaleString('en-BD')}</dd></div>
          <div><dt className="text-xs text-[#627D98]">Unit price</dt><dd className="mt-1 font-semibold">{formatTaka(receipt.unitPriceAtPurchase)}</dd></div>
          <div><dt className="text-xs text-[#627D98]">Total virtual amount</dt><dd className="mt-1 text-xl font-bold">{formatTaka(receipt.totalCost)}</dd></div>
          <div><dt className="text-xs text-[#627D98]">Wallet balance after purchase</dt><dd className="mt-1 font-semibold">{formatTaka(receipt.balanceAfter)}</dd></div>
        </dl>
        <p className="mt-7 rounded-xl bg-[#F8FAFC] p-4 text-sm leading-6 text-[#526B82]">This receipt records a simulated educational transaction. No real money was transferred and it is not a financial instrument.</p>
      </article>}
    </main>
  </div>;
}
