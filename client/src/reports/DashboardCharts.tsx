import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';
import type { InvestmentDay } from '../api/reports';
import FundingBar from '../funding/FundingBar';
import { formatVirtualTaka, numberFormat } from './report-format';
import { RECENT_DAYS, type ProgressCampaign, type RankedRow } from './dashboard-data';


const dayLabel = new Intl.DateTimeFormat('en-BD', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const percentFormat = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 0 });


function compactTaka(value: number) {
  if (value >= 10_000_000) return `৳${numberFormat.format(Math.round(value / 1_000_000) / 10)} cr`;
  if (value >= 100_000) return `৳${numberFormat.format(Math.round(value / 10_000) / 10)} lakh`;
  return `৳${numberFormat.format(value)}`;
}

// # Daily purchase volume
export function DailyVolumeChart({ daily, dates, unit = 'confirmed purchase' }: { daily: InvestmentDay[]; dates: string[]; unit?: string }) {
  const days = useMemo(() => {
    const byDate = new Map(daily.map(day => [day.date, day]));
    return dates.map(date => byDate.get(date) ?? { date, amount: '0', count: 0 });
  }, [daily, dates]);
  const total = days.reduce((sum, day) => sum + BigInt(day.amount), 0n);
  const purchases = days.reduce((sum, day) => sum + day.count, 0);
  const peak = Math.max(...days.map(day => Number(day.amount)), 0);
  const [active, setActive] = useState<number>();

  function pick(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - box.left) / box.width * days.length);
    setActive(Math.max(0, Math.min(days.length - 1, index)));
  }

  function step(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, Home: -days.length, End: days.length };
    if (event.key === 'Escape') { setActive(undefined); return; }
    if (!(event.key in moves)) return;
    event.preventDefault();
    setActive(current => Math.max(0, Math.min(days.length - 1, (current ?? days.length - 1) + moves[event.key])));
  }

  const focused = active === undefined ? undefined : days[active];

  return <div className="admin-chart">
    <p className="admin-chart-headline">
      <strong>{formatVirtualTaka(total.toString())}</strong>
      <span>{numberFormat.format(purchases)} {unit}{purchases === 1 ? '' : 's'}</span>
    </p>
    {peak === 0 ? <p className="admin-chart-empty">No confirmed purchases in the last {RECENT_DAYS} days.</p> : <>
      <div className="admin-volume">
        <p className="sr-only" aria-live="polite">{focused ? `${dayLabel.format(new Date(focused.date))}: ${formatVirtualTaka(focused.amount)}, ${focused.count} purchases` : ''}</p>
        <span className="admin-volume-peak" aria-hidden="true">{compactTaka(peak)}</span>
        <div role="img" tabIndex={0} aria-label={`Daily virtual purchase volume, last ${RECENT_DAYS} days. Use the arrow keys to read each day.`}
          className="admin-volume-plot" onPointerMove={pick} onPointerLeave={() => setActive(undefined)} onKeyDown={step} onBlur={() => setActive(undefined)}>
          {days.map((day, index) => <span key={day.date} className="admin-volume-bar" data-active={index === active}
            style={{ height: `${Number(day.amount) / peak * 100}%` }} />)}
        </div>
        {focused && <div aria-hidden="true" className="admin-chart-tooltip"
          style={{ left: `${(active! + .5) / days.length * 100}%` }} data-edge={active! < 4 ? 'start' : active! > days.length - 5 ? 'end' : undefined}>
          <span>{dayLabel.format(new Date(focused.date))}</span>
          <strong>{formatVirtualTaka(focused.amount)}</strong>
          <span>{numberFormat.format(focused.count)} purchase{focused.count === 1 ? '' : 's'}</span>
        </div>}
        <div className="admin-volume-axis" aria-hidden="true">
          <span>{dayLabel.format(new Date(days[0].date))}</span>
          <span>{dayLabel.format(new Date(days[Math.floor(days.length / 2)].date))}</span>
          <span>Today</span>
        </div>
      </div>
      <details className="admin-chart-table">
        <summary>View daily totals</summary>
        <table>
          <thead><tr><th scope="col">UTC date</th><th scope="col">Purchases</th><th scope="col">Virtual volume</th></tr></thead>
          <tbody>{days.filter(day => day.count).map(day => <tr key={day.date}>
            <th scope="row">{dayLabel.format(new Date(day.date))}</th><td>{numberFormat.format(day.count)}</td><td>{formatVirtualTaka(day.amount)}</td>
          </tr>)}</tbody>
        </table>
      </details>
    </>}
  </div>;
}

// # Campaign funding progress
export function CampaignProgressList({ campaigns, hrefFor = campaign => `/campaigns/${campaign.id}`, empty = 'No published campaigns yet.' }: {
  campaigns: ProgressCampaign[]; hrefFor?: (campaign: ProgressCampaign) => string; empty?: string;
}) {
  if (!campaigns.length) return <p className="admin-chart-empty">{empty}</p>;
  return <ul className="admin-progress" role="list">
    {campaigns.map(campaign => {
      return <li key={campaign.id}>
        <Link to={hrefFor(campaign)} className="admin-progress-row">
          <span className="admin-progress-title">{campaign.title}</span>
          <span className="admin-progress-percent">{percentFormat.format(campaign.percent)}%</span>
          <span className="admin-progress-bar"><FundingBar percent={campaign.percent} /></span>
          <span className="admin-progress-amounts">{campaign.summary}</span>
        </Link>
      </li>;
    })}
  </ul>;
}

// # Ranked horizontal bars

export function RankedBars({ rows, empty, caption }: { rows: RankedRow[]; empty: string; caption: string }) {
  const visible = rows.filter(row => row.value > 0).sort((a, b) => b.value - a.value);
  const peak = visible[0]?.value ?? 0;
  if (!peak) return <p className="admin-chart-empty">{empty}</p>;
  return <table className="admin-ranked">
    <caption className="sr-only">{caption}</caption>
    <tbody>{visible.map(row => <tr key={row.key} title={`${row.label}: ${row.display}`}>
      <th scope="row">{row.label}</th>
      <td className="admin-ranked-track" aria-hidden="true"><span style={{ width: `${Math.max(row.value / peak * 100, 1.5)}%` }} /></td>
      <td className="admin-ranked-value">{row.display}</td>
    </tr>)}</tbody>
  </table>;
}


