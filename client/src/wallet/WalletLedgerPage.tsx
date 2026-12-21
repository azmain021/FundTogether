import { useEffect, useRef, useState } from 'react';
import { getWallet, getWalletLedger } from '../api/wallet';
import { apiRequest } from '../api/client';
import type { WalletLedger, WalletTransaction } from '../api/wallet';
import SiteHeader from '../layout/SiteHeader';
import { formatTaka } from './format-taka';
import BusinessDeposits from './BusinessDeposits';

const dateFormat = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short' });
const pageButton = 'rounded-lg border border-divider bg-white px-4 py-2 font-semibold text-primary disabled:opacity-50';

function LedgerEntries({ page, onPageChange, business }: { page: number; onPageChange: (page: number) => void; business: boolean }) {
  const [ledger, setLedger] = useState<WalletLedger>();
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<WalletTransaction>();
  const receiptDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (receipt && receiptDialog.current && !receiptDialog.current.open) receiptDialog.current.showModal(); }, [receipt]);
  async function openReceipt(id: string) {
    try {
      setError('');
      setReceipt(await apiRequest<WalletTransaction>(`${business ? '/business/wallet/transactions' : '/transactions'}/${id}/receipt`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load the transaction receipt.'); }
  }

  useEffect(() => {
    const request = new AbortController();
    getWalletLedger(page, request.signal, business).then(setLedger).catch((error: unknown) => {
      if (!request.signal.aborted) {
        setError(error instanceof Error ? error.message : 'Could not load the wallet ledger.');
      }
    });
    return () => request.abort();
  }, [page, business]);

  return (
    <>
      {error && <p role="alert" className="mt-6 text-sm text-red-700">{error}</p>}
      {!error && !ledger && <p role="status" className="mt-6 text-sm text-muted">Loading ledger…</p>}
      {ledger?.transactions.length === 0 && <p className="mt-6 text-sm text-muted">No transactions on this page.</p>}
      {ledger && ledger.transactions.length > 0 && (
        <div role="region" aria-label="Wallet transactions" tabIndex={0} className="scroll-region mt-4 overflow-x-auto rounded-xl border border-divider bg-white">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="bg-canvas text-muted">
              <tr>
                <th scope="col" className="px-4 py-3">Date</th>
                <th scope="col" className="px-4 py-3">Transaction</th>
                <th scope="col" className="px-4 py-3">Reference</th>
                <th scope="col" className="px-4 py-3 text-right">Amount</th>
                <th scope="col" className="px-4 py-3 text-right">Balance after</th>
              </tr>
            </thead>
            <tbody>
              {ledger.transactions.map((entry) => {
                const credit = ['starter_credit', 'transfer_credit', 'repayment_credit', 'fixture_income', 'business_deposit'].includes(entry.type);
                const label = entry.type === 'transfer_credit' && entry.investmentId && !business ? 'Investment refund' :
                  { starter_credit: 'Starter credit', investment_debit: 'Investment debit', transfer_debit: 'Outgoing transfer', transfer_credit: 'Incoming transfer', repayment_credit: 'Repayment received', fixture_income: 'Synthetic fixture income', business_deposit: 'Simulated external funding', business_withdrawal: 'Simulated withdrawal' }[entry.type];
                return (
                  <tr key={entry._id} className="border-t border-divider">
                    <td className="px-4 py-3">{dateFormat.format(new Date(entry.createdAt))}</td>
                    <td className="px-4 py-3">{label}</td>
                    <td className="px-4 py-3"><button type="button" className="font-semibold text-primary hover:underline" onClick={() => void openReceipt(entry._id)}>{entry.reference ?? entry._id}</button></td>
                    <td className={`px-4 py-3 text-right tabular-nums ${credit ? 'text-primary' : 'text-muted'}`}>
                      {credit ? '+' : '−'}{formatTaka(entry.amount)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatTaka(entry.balanceAfter)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {receipt && <dialog ref={receiptDialog} aria-label="Virtual transaction receipt" onCancel={event => { event.preventDefault(); setReceipt(undefined); }} className="m-auto max-h-[90vh] w-[min(92vw,32rem)] overflow-y-auto rounded-xl border border-divider bg-white p-5 text-ink shadow-xl backdrop:bg-ink/50">
        <h2 className="text-lg font-bold">Virtual transaction receipt</h2>
        <dl className="mt-4 space-y-3 text-sm"><div><dt className="text-muted">Reference</dt><dd className="break-all">{receipt.reference ?? receipt._id}</dd></div><div><dt className="text-muted">Type</dt><dd className="capitalize">{receipt.type.replaceAll('_', ' ')}</dd></div><div><dt className="text-muted">Amount</dt><dd className="font-bold">{formatTaka(receipt.amount)}</dd></div><div><dt className="text-muted">Balance after</dt><dd>{formatTaka(receipt.balanceAfter)}</dd></div><div><dt className="text-muted">Date</dt><dd>{dateFormat.format(new Date(receipt.createdAt))}</dd></div></dl>
        <button type="button" className="capital-button mt-4" onClick={() => setReceipt(undefined)}>Close receipt</button>
      </dialog>}
      {(page > 1 || ledger?.hasNext) && (
        <nav aria-label="Ledger pages" className="mt-6 flex items-center justify-between gap-4 text-sm">
          <button className={pageButton} disabled={page === 1} onClick={() => onPageChange(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button className={pageButton} disabled={!ledger?.hasNext} onClick={() => onPageChange(page + 1)}>Next</button>
        </nav>
      )}
    </>
  );
}

// Banking
export default function WalletLedgerPage({ business = false }: { business?: boolean }) {
  const [page, setPage] = useState(1);
  const [balance, setBalance] = useState<number>();
  const [balanceError, setBalanceError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    getWallet(request.signal, business).then(summary => setBalance(summary.balance)).catch((error: unknown) => {
      if (!request.signal.aborted) setBalanceError(error instanceof Error ? error.message : 'Could not load the account balance.');
    });
    return () => request.abort();
  }, [business, refresh]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container workspace-page">
        <h1 className="dashboard-title">{business ? 'Business virtual account' : 'Wallet ledger'}</h1>
        <p className="dashboard-subtitle">Transaction history for your virtual {business ? 'business account' : 'wallet'}.</p>
        {<section className="workspace-card mt-6 p-5">
          <h2 className="text-sm font-semibold text-muted">Available virtual balance</h2>
          {balanceError ? <p role="alert" className="mt-2 text-sm text-red-700">{balanceError}</p> :
            balance === undefined ? <p role="status" className="mt-2 text-sm text-muted">Loading balance…</p> :
              <p className="mt-2 text-2xl font-semibold tabular-nums">{formatTaka(balance)}</p>}
        </section>}
        {business && balance !== undefined && <BusinessDeposits onChange={() => setRefresh(value => value + 1)} />}
        {/* Withdrawals */}
        {business && balance !== undefined && <BusinessDeposits withdrawal balance={balance} onChange={() => { setPage(1); setRefresh(value => value + 1); }} />}
        {(!business || balance !== undefined) && <LedgerEntries key={`${business}-${page}-${refresh}`} page={page} onPageChange={setPage} business={business} />}
      </main>
    </div>
  );
}
