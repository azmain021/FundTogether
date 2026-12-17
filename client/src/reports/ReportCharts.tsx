import type { InvestmentDay, ReportStatus } from '../api/reports';
import FundingBar from '../funding/FundingBar';
import { formatVirtualTaka, numberFormat, reportLabel } from './report-format';

export function StatusChart({ rows, empty }: { rows: ReportStatus[]; empty: string }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (!total) return <p className="mt-4 text-sm text-muted">{empty}</p>;
  return <ul className="mt-4 space-y-3">
    {rows.map(row => <li key={row.status}>
      <div className="mb-1 flex justify-between gap-3 text-sm"><span>{reportLabel(row.status)}</span><strong>{numberFormat.format(row.count)}</strong></div>
      <FundingBar percent={row.count / total * 100} />
    </li>)}
  </ul>;
}

const dayLabel = new Intl.DateTimeFormat('en-BD', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function InvestmentChart({ days }: { days: InvestmentDay[] }) {
  if (!days.length) return <p className="mt-4 text-sm text-muted">No confirmed investments in this period.</p>;
  const peak = days.reduce((max, day) => BigInt(day.amount) > BigInt(max) ? day.amount : max, '0');
  const scale = Number(peak) || 1;
  return <>
    <figure className="mt-5">
      <figcaption className="mb-2 text-sm text-muted">UTC days with purchases · Peak {formatVirtualTaka(peak)} virtual</figcaption>
      <div role="region" aria-label="Daily virtual investment bar chart" tabIndex={0} className="overflow-x-auto rounded-xl focus-visible:outline-focus">
        <div aria-hidden="true" className="flex min-w-max gap-3 border-b border-divider px-3 pt-2">
          {days.map(day => <div key={day.date} title={`${day.date} · ${formatVirtualTaka(day.amount)} virtual · ${day.count} purchases`} className="flex w-12 flex-col items-center gap-2">
            <div className="flex h-36 w-full items-end border-b border-divider px-2">
              <div className="w-full rounded-t-md bg-primary" style={{ height: `${Number(day.amount) / scale * 100}%` }} />
            </div>
            <span className="pb-2 text-xs text-muted">{dayLabel.format(new Date(day.date))}</span>
          </div>)}
        </div>
      </div>
    </figure>
    <details className="mt-4 text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary">View daily totals</summary>
      <div role="region" aria-label="Daily totals table" tabIndex={0} className="scroll-region mt-3 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="bg-canvas"><tr><th scope="col" className="px-3 py-2">UTC date</th><th scope="col" className="px-3 py-2 text-right">Purchases</th><th scope="col" className="px-3 py-2 text-right">Virtual volume</th></tr></thead>
          <tbody>{days.map(day => <tr key={day.date} className="border-b border-divider">
            <th scope="row" className="whitespace-nowrap px-3 py-2 font-medium">{day.date}</th><td className="px-3 py-2 text-right">{numberFormat.format(day.count)}</td><td className="px-3 py-2 text-right">{formatVirtualTaka(day.amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </>;
}
