import type { RepaymentAgreement, RepaymentPreview as Preview } from '../api/repayments';
import { formatTaka } from '../wallet/format-taka';
import { frequencyLabels, returnRateLabel } from './repayment-display';

// Agreement
export function RepaymentTerms({ agreement }: { agreement: RepaymentAgreement }) {
  return <dl className="grid grid-cols-2 gap-3 text-sm">
    <div><dt className="text-muted">Annual simple return</dt><dd className="font-semibold tabular-nums">{returnRateLabel(agreement.annualReturnRateBps)}</dd></div>
    <div><dt className="text-muted">Investment duration</dt><dd className="font-semibold">{agreement.investmentDurationMonths} months</dd></div>
    <div><dt className="text-muted">Repayment frequency</dt><dd className="font-semibold">{frequencyLabels[agreement.repaymentFrequencyMonths]}</dd></div>
    <div><dt className="text-muted">Principal repayment</dt><dd className="font-semibold">At maturity</dd></div>
  </dl>;
}

// Schedule
export function RepaymentScheduleTable({ preview, title = 'Expected repayment schedule', actualDates = false, campaignEstimate = false }: {
  preview: Preview; title?: string; actualDates?: boolean; campaignEstimate?: boolean;
}) {
  const maturity = actualDates ? preview.installments.at(-1)?.dueDate : undefined;
  return <section className="mt-4 min-w-0 max-w-full rounded-xl border border-divider bg-white p-4 text-sm" aria-label={title}>
    <h3 className="font-bold text-ink">{title}</h3>
    <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
      <div><dt className="text-muted">Expected returns</dt><dd className="font-semibold tabular-nums">{formatTaka(preview.totalReturn)}</dd></div>
      <div><dt className="text-muted">Principal at maturity</dt><dd className="font-semibold tabular-nums">{formatTaka(preview.principal)}</dd></div>
      <div><dt className="text-muted">Total expected repayment</dt><dd className="font-semibold tabular-nums">{formatTaka(preview.totalObligation)}</dd></div>
      {maturity && <div><dt className="text-muted">Maturity date (UTC)</dt><dd className="font-semibold">{new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(maturity))}</dd></div>}
    </dl>
    <p className="mt-3 text-xs text-muted">{actualDates ? 'Scheduled using the actual funding settlement date.' : 'Dates are determined by successful funding settlement.'} Virtual obligations only; payments depend on available business funds. {campaignEstimate && 'The full-target preview is illustrative; rounding is applied to each investment.'}</p>
    <div role="region" aria-label="Expected installment amounts" tabIndex={0} className="scroll-region mt-3 max-h-72 overflow-auto rounded-lg border border-divider print:max-h-none print:overflow-visible">
      <table className="w-full min-w-[330px] text-left text-xs tabular-nums">
        <thead className="sticky top-0 bg-canvas text-muted print:static"><tr><th className="px-2 py-2" scope="col">{actualDates ? 'Due date (UTC)' : 'After settlement'}</th><th className="px-2 py-2 text-right" scope="col">Return</th><th className="px-2 py-2 text-right" scope="col">Principal</th><th className="px-2 py-2 text-right" scope="col">Total due</th>{preview.installments.some(row => row.paymentStatus) && <th className="px-2 py-2" scope="col">Payment status</th>}</tr></thead>
        <tbody className="divide-y divide-divider">{preview.installments.map(row => <tr key={row.installmentNumber}><td className="px-2 py-2">{actualDates && row.dueDate ? new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(row.dueDate)) : `${row.monthsAfterSettlement} mo.`}</td><td className="px-2 py-2 text-right">{formatTaka(row.returnAmount)}</td><td className="px-2 py-2 text-right">{formatTaka(row.principalAmount)}</td><td className="px-2 py-2 text-right font-semibold">{formatTaka(row.totalAmount)}</td>{row.paymentStatus && <td className="px-2 py-2 capitalize">{row.paymentStatus} · {formatTaka(row.actualReceived ?? 0)} received{Boolean(row.reservedAmount) && <> · {formatTaka(row.reservedAmount ?? 0)} reserved</>}</td>}</tr>)}</tbody>
      </table>
    </div>
  </section>;
}
