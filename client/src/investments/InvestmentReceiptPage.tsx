import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { getInvestmentReceipt, type InvestmentReceiptDetails } from '../api/investments';
import SiteHeader from '../layout/SiteHeader';
import { formatTaka } from '../wallet/format-taka';
import { RepaymentScheduleTable, RepaymentTerms } from '../campaigns/RepaymentTerms';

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

  return <div className="min-h-screen bg-canvas text-ink">
    <SiteHeader />
    <main id="main-content" tabIndex={-1} className="page-container workspace-page print:py-0">
      <Link to="/investor/history" className="workspace-back print:hidden">Investment history</Link>
      {error && <p role="alert" className="mt-6 text-sm text-red-700">{error}</p>}
      {!receipt && !error && <p role="status" className="mt-6 text-sm text-muted">Loading receipt…</p>}
      {receipt && <article className="mx-auto mt-4 max-w-2xl rounded-xl border border-divider bg-white p-5 shadow-sm print:mt-0 print:max-w-none print:border-0 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-divider pb-5"><div><p className="text-xs font-bold uppercase tracking-widest text-primary">FundTogether</p><h1 className="mt-2 capital-heading">Investment receipt</h1><p className="mt-2 text-sm text-muted">{receipt.receiptNumber}</p></div><button onClick={() => window.print()} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white print:hidden">Print / Save as PDF</button></div>
        <dl className="mt-6 grid gap-5 sm:grid-cols-2">
          <div><dt className="text-xs text-muted">Date</dt><dd className="mt-1 font-semibold">{new Date(receipt.createdAt).toLocaleString('en-BD')}</dd></div>
          <div><dt className="text-xs text-muted">Campaign</dt><dd className="mt-1 font-semibold">{receipt.campaign.title}</dd></div>
          <div><dt className="text-xs text-muted">Units purchased</dt><dd className="mt-1 font-semibold">{receipt.units.toLocaleString('en-BD')}</dd></div>
          <div><dt className="text-xs text-muted">Unit price</dt><dd className="mt-1 font-semibold">{formatTaka(receipt.unitPriceAtPurchase)}</dd></div>
          <div><dt className="text-xs text-muted">Total virtual amount</dt><dd className="mt-1 text-xl font-bold">{formatTaka(receipt.totalCost)}</dd></div>
          <div><dt className="text-xs text-muted">Wallet balance after purchase</dt><dd className="mt-1 font-semibold">{formatTaka(receipt.balanceAfter)}</dd></div>
          {receipt.status === 'refunded' && <div><dt className="text-xs text-muted">Refunded virtual amount</dt><dd className="mt-1 font-semibold">{formatTaka(receipt.totalCost)}</dd>{receipt.refundedAt && <dd className="mt-1 text-xs text-muted">Returned {new Date(receipt.refundedAt).toLocaleString('en-BD')}</dd>}</div>}
        </dl>
        {receipt.status === 'refunded' && <p className="mt-5 rounded-lg bg-capital-quiet p-3 text-sm text-primary">The original purchase was refunded to your virtual wallet. This receipt preserves the purchase details.</p>}
        {receipt.status === 'confirmed' && receipt.settlementStatus === 'escrow' && <p className="mt-5 rounded-lg bg-capital-quiet p-3 text-sm text-primary">Your original virtual purchase is held in campaign escrow until funding settlement.</p>}
        {receipt.status === 'confirmed' && receipt.settlementStatus === 'refund_pending' && <p className="mt-5 rounded-lg bg-capital-quiet p-3 text-sm text-primary">Your virtual purchase is awaiting automatic refund.</p>}
        {receipt.status === 'confirmed' && receipt.settlementStatus === 'settled' && <p className="mt-5 rounded-lg bg-capital-quiet p-3 text-sm text-primary">The campaign funding has been transferred to the virtual business account.</p>}
        {receipt.repaymentAgreement && <section className="mt-5 border-t border-divider pt-4">
          <h2 className="mb-3 font-bold">Agreement at purchase</h2>
          <RepaymentTerms agreement={receipt.repaymentAgreement} />
          {receipt.repaymentSchedule?.status === 'cancelled' ? <p className="mt-3 text-sm text-muted">The provisional repayment obligations were cancelled when this investment was refunded.</p> : receipt.repaymentSchedule && <>
            <RepaymentScheduleTable preview={receipt.repaymentSchedule} actualDates={receipt.repaymentSchedule.status === 'scheduled'} />
            <p className="mt-3 text-sm text-muted">Scheduled repayments received {formatTaka(receipt.repaymentSchedule.actualReceived ?? 0)}. Expected amounts remain obligations until a payment is actually credited.</p>
          </>}
        </section>}
      </article>}
    </main>
  </div>;
}
