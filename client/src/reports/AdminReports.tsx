import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../api/client';
import { getReportsOverview, overviewCsvUrl, type ReportsOverview } from '../api/reports';
import SiteHeader from '../layout/SiteHeader';
import { InvestmentChart, StatusChart } from './ReportCharts';
import { formatAge, formatPercent, formatVirtualTaka, numberFormat, reportLabel } from './report-format';
import { FinancialActivityStats } from './FinancialOverview';

const panel = 'min-w-0 workspace-card';
const dateInput = 'mt-2 block w-full rounded-xl border border-divider bg-white px-3 py-2.5 font-normal';
const dateTime = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short' });

function Overview({ report }: { report: ReportsOverview }) {
  const { businesses, backlog, campaigns, campaignReviews, investments, activeInvestors, topSectors } = report;
  const kpis = [
    { label: 'Businesses', value: numberFormat.format(businesses.reduce((total, item) => total + item.count, 0)) },
    { label: 'Campaigns', value: numberFormat.format(campaigns.reduce((total, item) => total + item.count, 0)) },
    { label: 'Pending applications', value: numberFormat.format(backlog.pendingCount) },
    { label: 'Active investors', value: numberFormat.format(activeInvestors) },
    { label: 'Confirmed purchases', value: numberFormat.format(investments.count) },
    { label: 'Virtual investment volume', value: formatVirtualTaka(investments.amount) },
  ];
  return <>
    <p className="mt-5 text-sm text-muted">Updated <time dateTime={report.generatedAt}>{dateTime.format(new Date(report.generatedAt))}</time></p>
    <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
      {kpis.map(item => <div key={item.label} className={panel}>
        <dt className="text-sm font-semibold text-muted">{item.label}</dt>
        <dd className="mt-2 break-words text-xl font-bold text-ink sm:text-2xl">{item.value}</dd>
      </div>)}
    </dl>
      {report.financial && <section className="mt-5 workspace-card"><h2 className="text-lg font-bold">Virtual financial activity in selected date range</h2><FinancialActivityStats activity={report.financial} /></section>}
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <section className={panel} aria-labelledby="report-backlog">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="report-backlog" className="text-lg font-bold">Application backlog</h2>
          <Link to="/admin/applications" className="inline-flex min-h-11 items-center text-sm font-bold text-primary hover:underline">Open review queue</Link>
        </div>
        <dl className="my-4 grid grid-cols-2 gap-3 rounded-xl bg-canvas p-3 text-sm">
          <div><dt className="text-muted">Oldest pending</dt><dd className="mt-1 font-bold">{formatAge(backlog.oldestPendingAgeMs)}</dd></div>
          <div><dt className="text-muted">Average turnaround</dt><dd className="mt-1 font-bold">{formatAge(backlog.averageTurnaroundMs)}</dd></div>
        </dl>
        <table className="w-full text-left text-sm">
          <thead className="bg-canvas"><tr><th scope="col" className="px-3 py-2">Review status</th><th scope="col" className="px-3 py-2 text-right">Pending</th><th scope="col" className="px-3 py-2 text-right">Oldest age</th></tr></thead>
          <tbody>{backlog.byStatus.map(row => <tr key={row.status} className="border-b border-divider">
            <th scope="row" className="px-3 py-2 font-medium">{reportLabel(row.status)}</th><td className="px-3 py-2 text-right">{numberFormat.format(row.count)}</td><td className="px-3 py-2 text-right">{formatAge(row.oldestAgeMs)}</td>
          </tr>)}</tbody>
        </table>
        <p className="mt-3 text-xs text-muted">Turnaround covers {numberFormat.format(backlog.decidedCount)} final decisions in this period.</p>
      </section>
      <section className={panel} aria-labelledby="report-investments">
        <h2 id="report-investments" className="text-lg font-bold">Investment volume over time</h2>
        <InvestmentChart days={investments.daily} />
      </section>
      <section className={panel} aria-labelledby="report-businesses">
        <h2 id="report-businesses" className="text-lg font-bold">Business verification</h2>
        <StatusChart rows={businesses} empty="No businesses were created in this period." />
      </section>
      <section className={panel} aria-labelledby="report-campaigns">
        <h2 id="report-campaigns" className="text-lg font-bold">Campaign status</h2>
        <StatusChart rows={campaigns} empty="No campaigns were created in this period." />
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-canvas p-3 text-sm">
          <div><dt className="text-muted">Approval rate</dt><dd className="mt-1 font-bold">{formatPercent(campaignReviews.approvalRate)} <span className="font-normal text-muted">({numberFormat.format(campaignReviews.approved)} reviews)</span></dd></div>
          <div><dt className="text-muted">Rejection rate</dt><dd className="mt-1 font-bold">{formatPercent(campaignReviews.rejectionRate)} <span className="font-normal text-muted">({numberFormat.format(campaignReviews.rejected)} reviews)</span></dd></div>
        </dl>
      </section>
      <section className={panel} aria-labelledby="report-sectors">
        <h2 id="report-sectors" className="text-lg font-bold">Top sectors by virtual funding</h2>
        {!topSectors.length && <p className="mt-4 text-sm text-muted">No sectors received virtual funding in this period.</p>}
        {!!topSectors.length && <table className="mt-4 w-full text-left text-sm">
          <thead className="bg-canvas"><tr><th scope="col" className="px-3 py-2">Sector</th><th scope="col" className="px-3 py-2 text-right">Virtual amount</th></tr></thead>
          <tbody>{topSectors.map(row => <tr key={row.sector} className="border-b border-divider">
            <th scope="row" className="px-3 py-2 font-medium">{reportLabel(row.sector)}</th><td className="px-3 py-2 text-right">{formatVirtualTaka(row.amount)}</td>
          </tr>)}</tbody>
        </table>}
      </section>
    </div>
  </>;
}

export default function AdminReports() {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const [attempt, setAttempt] = useState(0);
  const key = `${query}:${attempt}`;
  const [result, setResult] = useState<{ key: string; report?: ReportsOverview; error?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    getReportsOverview(query, controller.signal).then(report => {
      if (!controller.signal.aborted) setResult({ key, report });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const message = error instanceof ApiError && error.details.length ? error.details.join(' ')
        : error instanceof Error ? error.message : 'Could not load the report.';
      setResult({ key, error: message });
    });
    return () => controller.abort();
  }, [key, query]);

  const current = result?.key === key ? result : undefined;

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const field of ['from', 'to']) {
      const value = fields.get(field);
      if (typeof value === 'string' && value) next.set(field, value);
    }
    setParams(next);
    if (query === next.toString()) setAttempt(value => value + 1);
  }

  return <div className="min-h-screen bg-canvas text-ink">
    <SiteHeader />
    <main id="main-content" tabIndex={-1} className="page-container workspace-page">
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="dashboard-title">Platform reports</h1>
        {current?.report && <div className="flex flex-wrap gap-2">
          <a href={overviewCsvUrl(query)} className="capital-button">Download CSV</a>
          <a href={`/admin/reports/print?${new URLSearchParams([...new URLSearchParams(query), ['print', '1']]).toString()}`} target="_blank" rel="noopener"
            className="capital-button capital-action">Download PDF<span className="sr-only"> (opens a printable report in a new tab)</span></a>
        </div>}
      </div>
      <form key={query} onSubmit={applyDates} className={`${panel} mt-5 flex flex-wrap items-end gap-4 text-sm font-semibold`}>
        <label>From (UTC)<input className={dateInput} name="from" type="date" defaultValue={params.get('from') ?? ''} /></label>
        <label>To (UTC)<input className={dateInput} name="to" type="date" defaultValue={params.get('to') ?? ''} /></label>
        <button type="submit" className="rounded-xl bg-primary px-5 py-2.5 font-bold text-white hover:bg-ink">Apply dates</button>
        <button type="button" onClick={event => { event.currentTarget.form?.reset(); setParams({}); }} className="rounded-lg px-2 py-2.5 text-primary hover:underline">Clear dates</button>
        <button type="button" onClick={() => setAttempt(value => value + 1)} className="rounded-lg px-2 py-2.5 text-primary hover:underline">Refresh report</button>
      </form>
      <p className="mt-3 text-sm text-muted">Status counts use creation dates and show current status. Review and investment activity use decision and purchase dates.</p>
      {!current && <p role="status" className="mt-5 text-sm text-muted">Loading platform report…</p>}
      {current?.error && <div role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">
        {current.error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-bold underline">Try again</button>
      </div>}
      {current?.report && <Overview report={current.report} />}
    </main>
  </div>;
}
