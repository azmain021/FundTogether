import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../api/client';
import { createRequestId } from '../api/request-id';
import { purchaseInvestment } from '../api/investments';
import type { InvestmentReceipt } from '../api/investments';
import type { PublishedCampaignDetail } from '../api/types';
import { getWallet } from '../api/wallet';
import { formatTaka } from '../wallet/format-taka';
import { RepaymentScheduleTable, RepaymentTerms } from './RepaymentTerms';
import { useRepaymentPreview } from './repayment-display';

type Attempt = { units: number; idempotencyKey: string };
const primary = 'capital-button capital-action';

function savedAttempt(key: string): Attempt | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Attempt | null;
    if (value && Number.isInteger(value.units) && value.units >= 1 && value.units <= 10_000 &&
        typeof value.idempotencyKey === 'string') return value;
  } catch {
    // Checkout can still retry in memory when session storage is unavailable.
  }
}

function persistAttempt(key: string, attempt?: Attempt) {
  try {
    if (attempt) sessionStorage.setItem(key, JSON.stringify(attempt));
    else sessionStorage.removeItem(key);
  } catch {
    // Checkout can still retry in memory when session storage is unavailable.
  }
}

export default function InvestmentCheckout({ campaign, investorId, onRefresh }: {
  campaign: PublishedCampaignDetail;
  investorId: string;
  onRefresh: () => Promise<void>;
}) {
  const storageKey = `investment:${investorId}:${campaign._id}`;
  const [pending, setPending] = useState(() => savedAttempt(storageKey));
  const [walletBalance, setWalletBalance] = useState<number>();
  const [walletError, setWalletError] = useState(false);
  const [quantity, setQuantity] = useState('1');
  const [review, setReview] = useState<Attempt>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState(false);
  const [receipt, setReceipt] = useState<InvestmentReceipt>();
  const dialog = useRef<HTMLDialogElement>(null);
  const canBuy = campaign.acceptingInvestments;
  const repaymentPreview = useRepaymentPreview(campaign.repaymentAgreement, review ? review.units * campaign.unitPrice : undefined);

  useEffect(() => {
    if (!canBuy) return;
    const request = new AbortController();
    getWallet(request.signal).then(({ balance }) => {
      setWalletBalance(balance);
      setWalletError(false);
    }).catch(() => {
      if (!request.signal.aborted) setWalletError(true);
    });
    return () => request.abort();
  }, [canBuy]);

  useEffect(() => {
    if (review && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [review]);

  const units = Number(quantity);
  const maxUnits = Math.min(campaign.remainingUnits, 10_000);
  const validQuantity = Number.isInteger(units) && units >= 1 && units <= maxUnits;
  const cost = units * campaign.unitPrice;
  const canReview = canBuy && validQuantity && Number.isSafeInteger(cost) &&
    walletBalance !== undefined && cost <= walletBalance;

  function openReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending && !canReview) return;
    setError('');
    setReview(pending ?? { units, idempotencyKey: createRequestId() });
  }

  function closeReview() {
    dialog.current?.close();
    setReview(undefined);
  }

  async function refresh() {
    const [wallet, updatedCampaign] = await Promise.allSettled([getWallet(), onRefresh()]);
    if (wallet.status === 'fulfilled') {
      setWalletBalance(wallet.value.balance);
      setWalletError(false);
    }
    setRefreshError(wallet.status === 'rejected' || updatedCampaign.status === 'rejected');
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || saving || (!pending && (!canBuy || (campaign.repaymentAgreement && !repaymentPreview.preview)))) return;
    setSaving(true);
    setError('');
    persistAttempt(storageKey, review);
    try {
      const purchase = await purchaseInvestment(
        campaign._id, review.units, review.idempotencyKey, AbortSignal.timeout(15_000),
      );
      persistAttempt(storageKey);
      setPending(undefined);
      setReceipt(purchase);
      closeReview();
      await refresh();
    } catch (error: unknown) {
      const uncertain = !(error instanceof ApiError) || error.status === 0 || error.status >= 500 ||
        [401, 403, 408, 429].includes(error.status);
      if (uncertain) {
        setPending(review);
        setError('We could not confirm the result. Retry this purchase to check its status.');
      } else {
        persistAttempt(storageKey);
        setPending(undefined);
        setError(error instanceof Error ? error.message : 'Could not complete the purchase.');
        await refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <aside id="campaign-checkout" tabIndex={-1} className="rounded-xl border border-divider bg-capital-quiet p-5 sm:p-6">
      <h2 className="text-xl font-bold">{canBuy ? 'Buy virtual units' : 'Campaign purchases'}</h2>
      {walletBalance !== undefined && (
        <p className="mt-4 text-sm font-semibold" data-testid="checkout-wallet-balance">Available balance {formatTaka(walletBalance)}</p>
      )}
      {walletError && <p role="alert" className="mt-4 text-sm text-red-700">Could not load your wallet. <button type="button" className="underline" onClick={() => void refresh()}>Try again</button></p>}
      {refreshError && <p role="status" className="mt-4 text-sm text-muted">Some figures could not be refreshed. <button type="button" className="underline" onClick={() => void refresh()}>Refresh figures</button></p>}
      {(canBuy || pending) ? (
        <form onSubmit={openReview} className="mt-5 space-y-3">
          {pending ? (
            <p className="text-sm text-muted">Check the result of your previous request for {pending.units} virtual units.</p>
          ) : (
            <>
              <label htmlFor="investment-units" className="block text-sm font-semibold">Units</label>
              <input id="investment-units" type="number" min={1} max={maxUnits} step={1} required
                aria-invalid={!validQuantity} aria-describedby={!validQuantity ? 'unit-quantity-error' : undefined}
                className="capital-field"
                value={quantity} onChange={event => setQuantity(event.target.value)} />
              {validQuantity ? <dl className="sample-quote"><div><dt>Estimated virtual total</dt><dd>{formatTaka(cost)}</dd></div></dl>
                : <p id="unit-quantity-error" className="text-sm text-error-text">Enter a whole number from 1 to {maxUnits.toLocaleString('en-BD')}.</p>}
              {validQuantity && walletBalance !== undefined && cost > walletBalance && (
                <p className="text-sm text-red-700">Your virtual wallet has insufficient funds.</p>
              )}
            </>
          )}
          <button className={primary} disabled={saving || (!pending && !canReview)}>
            {pending ? 'Review previous purchase' : 'Review purchase'}
          </button>
        </form>
      ) : <p className="mt-5 text-sm text-muted">{campaign.financialModel === 'repayment' && campaign.status === 'active' ? 'Purchases are awaiting repayment agreement availability.' : 'This campaign is closed to purchases.'}</p>}
      {receipt && (
        <section aria-labelledby="purchase-confirmed" className="mt-6 rounded-xl border border-[#A7F3D0] bg-capital-quiet p-4">
          <h3 id="purchase-confirmed" className="font-bold text-primary">{receipt.investment.status === 'refunded' ? 'Purchase refunded' : 'Purchase confirmed'}</h3>
          <dl className="mt-2 space-y-2 break-words text-sm">
            <div><dt>Receipt number</dt><dd className="font-semibold">{receipt.receiptNumber}</dd></div>
            <div><dt>{receipt.investment.units} virtual units</dt><dd className="font-semibold">{formatTaka(receipt.investment.totalCost)}</dd></div>
            <div><dt>Balance after purchase</dt><dd className="font-semibold">{formatTaka(receipt.walletBalance)}</dd></div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link to={`/investor/receipts/${receipt.investment._id}`} className="capital-link">View receipt</Link>
            <Link to="/investor/wallet" className="capital-link">View wallet ledger</Link>
          </div>
        </section>
      )}
      <dialog ref={dialog} aria-labelledby="purchase-review-title"
        onCancel={event => { event.preventDefault(); if (!saving) closeReview(); }}
        className="checkout-dialog m-auto max-h-[90vh] w-[min(92vw,32rem)] overflow-y-auto rounded-2xl border border-divider bg-white p-5 text-ink shadow-xl backdrop:bg-ink/50 sm:p-6">
        {review && (
          <form onSubmit={confirm}>
            <h2 id="purchase-review-title" className="text-xl font-bold">{pending ? 'Check your purchase' : 'Confirm purchase'}</h2>
            <p className="mt-2 text-sm text-muted">{campaign.title}</p>
            <dl className="sample-quote my-4">
              <div><dt>Virtual units</dt><dd>{review.units}</dd></div>
              <div><dt>Per virtual unit</dt><dd>{formatTaka(campaign.unitPrice)}</dd></div>
              <div className="font-bold"><dt>Virtual total</dt><dd>{formatTaka(review.units * campaign.unitPrice)}</dd></div>
              {!pending && walletBalance !== undefined && (
                <div><dt>Projected virtual balance</dt><dd>{formatTaka(walletBalance - review.units * campaign.unitPrice)}</dd></div>
              )}
            </dl>
            {campaign.repaymentAgreement && <section className="mb-4 border-t border-divider pt-3">
              <h3 className="mb-3 font-bold">Agreed repayment terms</h3>
              <RepaymentTerms agreement={campaign.repaymentAgreement} />
              {repaymentPreview.loading && <p role="status" className="mt-3 text-sm text-muted">Calculating expected payments…</p>}
              {repaymentPreview.error && <p role="alert" className="mt-3 text-sm text-error-text">{repaymentPreview.error}</p>}
              {repaymentPreview.preview && <RepaymentScheduleTable preview={repaymentPreview.preview} />}
            </section>}
            {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
            {!pending && !canBuy && <p role="status" className="mb-4 text-sm text-muted">This campaign has stopped accepting purchases.</p>}
            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" disabled={saving} onClick={closeReview} className="capital-button">Close</button>
              <button className={primary} disabled={saving || (!pending && (!canBuy || (!!campaign.repaymentAgreement && !repaymentPreview.preview)))}>{saving ? 'Submitting…' : pending ? 'Retry purchase' : 'Confirm purchase'}</button>
            </div>
          </form>
        )}
      </dialog>
    </aside>
  );
}
