import { useState } from 'react';
import { Link } from 'react-router';
import type { AnalyticsMetrics } from '../api/analytics';
import { campaignStatusLabels } from '../campaigns/campaign-display';
import FundingBar from '../funding/FundingBar';
import { analyticsControl, analyticsLink, analyticsPanel, formatAmount, formatAnalyticsDate, formatCount } from './analytics-display';

function FundingChart({ daily }: Pick<AnalyticsMetrics, 'daily'>) {
  const [measure, setMeasure] = useState<'amount' | 'units'>('amount');
  const span = Math.max(1, Math.ceil(daily.length / 31));
  const groups = Array.from({ length: Math.ceil(daily.length / span) }, (_, index) => {
    const days = daily.slice(index * span, (index + 1) * span);
    const amount = days.reduce((total, day) => total + BigInt(day.amount), 0n);
    const units = days.reduce((total, day) => total + day.units, 0);
    return { from: days[0].date, to: days[days.length - 1].date, amount, units };
  });
  const values = groups.map(group => measure === 'units' ? BigInt(group.units) : group.amount);
  const scale = values.reduce((max, value) => value > max ? value : max, 0n);

  return (
    <section className={analyticsPanel} aria-labelledby="funding-trend">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="funding-trend" className="text-xl font-semibold">Funding over time</h2>
        <label className="flex items-center gap-2 text-sm font-medium">
          Show
          <select className={analyticsControl} value={measure} onChange={event => setMeasure(event.target.value === 'units' ? 'units' : 'amount')}>
            <option value="amount">Virtual taka</option>
            <option value="units">Virtual units</option>
          </select>
        </label>
      </div>
      <p className="mt-2 text-sm text-muted">Confirmed purchases grouped by {span === 1 ? 'day' : `${span}-day intervals`} in Dhaka time.</p>
      {!daily.length && <p className="mt-3 text-sm text-muted">No daily funding totals in this period.</p>}
      {!!daily.length && <><div aria-hidden="true" className="mt-4">
        <div className="text-right text-xs tabular-nums text-muted">{measure === 'amount' ? formatAmount(String(scale)) : formatCount(Number(scale))}</div>
        <div className="flex h-32 items-end gap-0.5 border-y border-divider px-0.5 sm:h-40 sm:gap-1">
          {groups.map((group, index) => (
            <div
              key={group.from}
              className="max-w-12 flex-1 rounded-t-sm bg-capital-teal"
              style={{ height: scale ? `${Number((values[index] * 1000n) / scale) / 10}%` : 0, minHeight: values[index] ? 2 : 0 }}
              title={`${formatAnalyticsDate(group.from)}${group.to === group.from ? '' : ` – ${formatAnalyticsDate(group.to)}`} · ${formatAmount(String(group.amount))} · ${formatCount(group.units)} units`}
            />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs tabular-nums text-muted">
          <span>{formatAnalyticsDate(daily[0].date)}</span>
          {daily.length > 1 && <span>{formatAnalyticsDate(daily[daily.length - 1].date)}</span>}
        </div>
      </div>
      <details className="mt-4">
        <summary className={`w-fit cursor-pointer py-2 text-sm ${analyticsLink}`}>View daily totals</summary>
        <div tabIndex={0} role="region" aria-label="Daily funding table" className="mt-2 max-h-72 overflow-auto rounded-md border border-divider focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-canvas text-muted">
              <tr><th scope="col" className="p-2 text-left">Date</th><th scope="col" className="p-2 text-right">Virtual amount</th><th scope="col" className="p-2 text-right">Units</th></tr>
            </thead>
            <tbody className="divide-y divide-divider tabular-nums">
              {daily.map(day => <tr key={day.date}><th scope="row" className="p-2 text-left font-medium">{formatAnalyticsDate(day.date)}</th><td className="p-2 text-right">{formatAmount(day.amount)}</td><td className="p-2 text-right">{formatCount(day.units)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </details></>}
    </section>
  );
}

function CampaignComparison({ campaigns, snapshot }: { campaigns: AnalyticsMetrics['campaigns']; snapshot: boolean }) {
  return (
    <section className={analyticsPanel} aria-labelledby="campaign-comparison">
      <h2 id="campaign-comparison" className="text-xl font-semibold">{campaigns.length === 1 ? 'Campaign progress' : 'Campaign comparison'}</h2>
      <p className="mt-2 text-sm text-muted">Progress uses lifetime virtual funding. Time elapsed updates in whole days while a campaign runs.</p>
      <ul className="mt-4 divide-y divide-divider border-y border-divider">
        {campaigns.map(campaign => (
          <li key={campaign.id} className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.7fr)] sm:gap-6">
            <div className="min-w-0">
              {snapshot ? <p className="font-semibold wrap-anywhere">{campaign.title}</p> : <Link to={`/business/campaigns/${campaign.id}`} className={`wrap-anywhere ${analyticsLink}`}>{campaign.title}</Link>}
              <p className="mt-1 text-sm text-muted">{campaignStatusLabels[campaign.status]}</p>
            </div>
            <div className="min-w-0 text-sm tabular-nums">
              <p className="wrap-anywhere"><strong>{campaign.fundedPercent}% funded</strong> · {formatAmount(campaign.funded)} of {formatAmount(campaign.target)}</p>
              <div className="mt-2"><FundingBar percent={campaign.fundedPercent} /></div>
              <p className="mt-1.5 text-muted">{campaign.elapsedPercent === null ? 'Funding window has no dates' : `${campaign.elapsedPercent}% of funding window elapsed`}</p>
              {campaign.elapsedPercent !== null && <div aria-hidden="true" className="mt-2 h-1 rounded-sm bg-canvas ring-1 ring-divider">
                <div className="h-full rounded-sm bg-capital-control" style={{ width: `${campaign.elapsedPercent}%` }} />
              </div>}
            </div>
            <div className="min-w-0 text-sm tabular-nums">
              <p className="font-semibold wrap-anywhere">{formatAmount(campaign.period.amount)}</p>
              <p className="mt-1 text-muted">{formatCount(campaign.period.units)} units in selected period</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AnalyticsMetricsView({ metrics, snapshot = false }: { metrics: AnalyticsMetrics; snapshot?: boolean }) {
  const { totals, watchlist, daily, campaigns } = metrics;
  if (!campaigns.length) {
    return <section className={analyticsPanel}><h2 className="text-xl font-semibold">No campaigns yet</h2><p className="mt-2 text-muted">Campaign metrics will appear here once you create a campaign.</p><Link to="/business/campaigns" className={`mt-4 inline-flex min-h-11 items-center ${analyticsLink}`}>Open My Campaigns</Link></section>;
  }

  return <div className="grid gap-5 lg:gap-6">
    <section className={analyticsPanel} aria-labelledby="period-overview">
      <h2 id="period-overview" className="text-xl font-semibold">Selected period</h2>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
        {[
          ['Virtual funding', formatAmount(totals.amount)],
          ['Virtual units purchased', formatCount(totals.units)],
          ['Unique investors', formatCount(totals.uniqueInvestors)],
          ['Repeat investors', formatCount(totals.repeatInvestors)],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 border-t border-divider pt-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      {!totals.purchases && <p className="mt-4 text-sm text-muted">There were no confirmed purchases in this period. Lifetime campaign progress is shown below.</p>}
    </section>
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-6">
      <FundingChart daily={daily} />
      <section className={analyticsPanel} aria-labelledby="purchase-activity">
        <h2 id="purchase-activity" className="text-xl font-semibold">Purchase activity</h2>
        <dl className="mt-3 divide-y divide-divider text-sm tabular-nums">
          {[
            ['Confirmed purchases', formatCount(totals.purchases)],
            ['Average purchase', formatAmount(totals.average)],
            ['Median purchase', formatAmount(totals.median)],
            ['Largest purchase', formatAmount(totals.largest)],
            ['Watchlist conversion', watchlist.conversionPercent === null ? '—' : `${watchlist.conversionPercent}%`],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2.5">
              <dt className="text-muted">{label}</dt>
              <dd className="min-w-0 text-right font-semibold wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-muted">{formatCount(watchlist.converted)} of {formatCount(watchlist.saved)} current saves led to a confirmed purchase in this period after saving.</p>
      </section>
    </div>
    <CampaignComparison campaigns={campaigns} snapshot={snapshot} />
  </div>;
}
