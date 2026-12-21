import type { CampaignFinancialState } from '../api/types';
import { formatTaka } from '../wallet/format-taka';

// Settlement
export default function CampaignSettlementPanel({ campaign }: {
  campaign: CampaignFinancialState & { totalUnits: number; remainingUnits: number; unitPrice: number };
}) {
  if (campaign.financialModel !== 'repayment') return null;
  const collected = (campaign.totalUnits - campaign.remainingUnits) * campaign.unitPrice;
  const settled = campaign.settledAmount ?? 0;
  const refunded = campaign.refundedAmount ?? 0;
  const escrow = Math.max(0, collected - settled - refunded);
  const labels = { escrow: 'Held in campaign escrow', settled: 'Funding settled', refund_pending: 'Refunds processing', refunded: 'Refunds completed' };
  return <section className="mt-5 rounded-xl border border-divider bg-white p-4 text-sm" aria-label="Virtual funding settlement">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">Virtual funding settlement</h3>
      <span className="font-semibold text-primary">{campaign.settlementStatus ? labels[campaign.settlementStatus] : 'Awaiting funding'}</span>
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
      <div><dt className="text-muted">Held in escrow</dt><dd className="mt-1 font-semibold tabular-nums">{formatTaka(escrow)}</dd></div>
      <div><dt className="text-muted">Funding transferred</dt><dd className="mt-1 font-semibold tabular-nums">{formatTaka(settled)}</dd></div>
      <div><dt className="text-muted">Refunded to investors</dt><dd className="mt-1 font-semibold tabular-nums">{formatTaka(refunded)}</dd></div>
    </dl>
    {campaign.settlementStatus === 'escrow' && <p className="mt-3 text-muted">Funds are reserved until the campaign reaches its target. Underfunded or cancelled campaigns return reserved amounts to investors.</p>}
    {campaign.settlementStatus === 'refund_pending' && <p className="mt-3 text-muted">Original virtual purchases are being returned to investors automatically.</p>}
    {campaign.settlementStatus === 'refunded' && <p className="mt-3 text-muted">All original virtual purchases have been refunded. Purchase records remain available.</p>}
    {campaign.cancellationReason && <p className="mt-3 break-words text-muted">Cancellation reason: {campaign.cancellationReason}</p>}
  </section>;
}
