import type { InvestmentDay, ReportStatus } from '../api/reports';
import { formatVirtualTaka, numberFormat, reportLabel } from './report-format';

export function StatusChart({ rows, empty }: { rows: ReportStatus[]; empty: string }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (!total) return <p className="mt-4 text-sm text-[#526B82]">{empty}</p>;
  return <ul className="mt-4 space-y-3">
    {rows.map(row => <li key={row.status}>
      <div className="mb-1 flex justify-between gap-3 text-sm"><span>{reportLabel(row.status)}</span><strong>{numberFormat.format(row.count)}</strong></div>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#E6EEF2]">
        <div className="h-full rounded-full bg-[#059669]" style={{ width: `${row.count / total * 100}%` }} />
      </div>
    </li>)}
  </ul>;
}

const dayLabel = new Intl.DateTimeFormat('en-BD', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export function InvestmentChart({ days }: { days: InvestmentDay[] }) {
  if (!days.length) return <p className="mt-4 text-sm text-[#526B82]">No confirmed investments in this period.</p>;
  const peak = days.reduce((max, day) => BigInt(day.amount) > BigInt(max) ? day.amount : max, '0');
  const scale = Number(peak) || 1;
  return <>
    <figure className="mt-5">
      <figcaption className="mb-2 text-sm text-[#526B82]">UTC days with purchases · Peak {formatVirtualTaka(peak)} virtual</figcaption>
      <div role="region" aria-label="Daily virtual investment bar chart" tabIndex={0} className="overflow-x-auto rounded-xl focus-visible:outline-[#047857]">
        <div aria-hidden="true" className="flex min-w-max gap-3 border-b border-[#DCE5EB] px-3 pt-2">
          {days.map(day => <div key={day.date} title={`${day.date} · ${formatVirtualTaka(day.amount)} virtual · ${day.count} purchases`} className="flex w-12 flex-col items-center gap-2">
            <div className="flex h-36 w-full items-end border-b border-[#CBD5E1] px-2">
              <div className="w-full rounded-t-md bg-[#059669]" style={{ height: `${Number(day.amount) / scale * 100}%` }} />
            </div>
            <span className="pb-2 text-xs text-[#526B82]">{dayLabel.format(new Date(day.date))}</span>
          </div>)}
        </div>
      </div>
    </figure>
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer font-semibold text-[#047857]">View daily totals</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left">
          <thead className="bg-[#F1F5F9]"><tr><th scope="col" className="px-3 py-2">UTC date</th><th scope="col" className="px-3 py-2 text-right">Purchases</th><th scope="col" className="px-3 py-2 text-right">Virtual volume</th></tr></thead>
          <tbody>{days.map(day => <tr key={day.date} className="border-b border-[#DCE5EB]">
            <th scope="row" className="whitespace-nowrap px-3 py-2 font-medium">{day.date}</th><td className="px-3 py-2 text-right">{numberFormat.format(day.count)}</td><td className="px-3 py-2 text-right">{formatVirtualTaka(day.amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </>;
}
