import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../api/client';
import { getReportsOverview, overviewCsvUrl, type ReportsOverview } from '../api/reports';
import AccountLinks from '../auth/AccountLinks';
import { InvestmentChart, StatusChart } from './ReportCharts';
import { formatAge, formatPercent, formatVirtualTaka, numberFormat, reportLabel } from './report-format';

const panel = 'min-w-0 rounded-2xl border border-[#DCE5EB] bg-white p-5 sm:p-6';
const dateInput = 'mt-2 block w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 font-normal';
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
    <p className="mt-5 text-sm text-[#526B82]">Updated <time dateTime={report.generatedAt}>{dateTime.format(new Date(report.generatedAt))}</time></p>
    <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
      {kpis.map(item => <div key={item.label} className={panel}>
        <dt className="text-sm font-semibold text-[#526B82]">{item.label}</dt>
        <dd className="mt-2 break-words text-xl font-bold text-[#102A43] sm:text-2xl">{item.value}</dd>
      </div>)}
    </dl>
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <section className={panel} aria-labelledby="report-backlog">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="report-backlog" className="text-lg font-bold">Application backlog</h2>
          <Link to="/admin/applications" className="text-sm font-bold text-[#047857] hover:underline">Open review queue</Link>
        </div>
        <dl className="my-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F6F9FB] p-3 text-sm">
          <div><dt className="text-[#526B82]">Oldest pending</dt><dd className="mt-1 font-bold">{formatAge(backlog.oldestPendingAgeMs)}</dd></div>
          <div><dt className="text-[#526B82]">Average turnaround</dt><dd className="mt-1 font-bold">{formatAge(backlog.averageTurnaroundMs)}</dd></div>
        </dl>
        <table className="w-full text-left text-sm">
          <thead className="bg-[#F1F5F9]"><tr><th scope="col" className="px-3 py-2">Review status</th><th scope="col" className="px-3 py-2 text-right">Pending</th><th scope="col" className="px-3 py-2 text-right">Oldest age</th></tr></thead>
          <tbody>{backlog.byStatus.map(row => <tr key={row.status} className="border-b border-[#DCE5EB]">
            <th scope="row" className="px-3 py-2 font-medium">{reportLabel(row.status)}</th><td className="px-3 py-2 text-right">{numberFormat.format(row.count)}</td><td className="px-3 py-2 text-right">{formatAge(row.oldestAgeMs)}</td>
          </tr>)}</tbody>
        </table>
        <p className="mt-3 text-xs text-[#526B82]">Turnaround covers {numberFormat.format(backlog.decidedCount)} final decisions in this period.</p>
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
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F6F9FB] p-3 text-sm">
          <div><dt className="text-[#526B82]">Approval rate</dt><dd className="mt-1 font-bold">{formatPercent(campaignReviews.approvalRate)} <span className="font-normal text-[#526B82]">({numberFormat.format(campaignReviews.approved)} reviews)</span></dd></div>
          <div><dt className="text-[#526B82]">Rejection rate</dt><dd className="mt-1 font-bold">{formatPercent(campaignReviews.rejectionRate)} <span className="font-normal text-[#526B82]">({numberFormat.format(campaignReviews.rejected)} reviews)</span></dd></div>
        </dl>
      </section>
      <section className={panel} aria-labelledby="report-sectors">
        <h2 id="report-sectors" className="text-lg font-bold">Top sectors by virtual funding</h2>
        {!topSectors.length && <p className="mt-4 text-sm text-[#526B82]">No sectors received virtual funding in this period.</p>}
        {!!topSectors.length && <table className="mt-4 w-full text-left text-sm">
          <thead className="bg-[#F1F5F9]"><tr><th scope="col" className="px-3 py-2">Sector</th><th scope="col" className="px-3 py-2 text-right">Virtual amount</th></tr></thead>
          <tbody>{topSectors.map(row => <tr key={row.sector} className="border-b border-[#DCE5EB]">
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

  return <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
    <header className="border-b border-[#DCE5EB] bg-white"><div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
      <Link to="/admin" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link><AccountLinks />
    </div></header>
    <main className="page-container py-10 sm:py-14">
      <Link to="/admin" className="text-sm font-bold text-[#047857]">Back to administrator account</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Platform reports</h1>
        {current?.report && <a href={overviewCsvUrl(query)} className="rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-bold text-[#047857] hover:bg-[#ECFDF5]">Download CSV</a>}
      </div>
      <form key={query} onSubmit={applyDates} className={`${panel} mt-5 flex flex-wrap items-end gap-4 text-sm font-semibold`}>
        <label>From (UTC)<input className={dateInput} name="from" type="date" defaultValue={params.get('from') ?? ''} /></label>
        <label>To (UTC)<input className={dateInput} name="to" type="date" defaultValue={params.get('to') ?? ''} /></label>
        <button type="submit" className="rounded-xl bg-[#047857] px-5 py-2.5 font-bold text-white hover:bg-[#065F46]">Apply dates</button>
        <button type="button" onClick={event => { event.currentTarget.form?.reset(); setParams({}); }} className="rounded-lg px-2 py-2.5 text-[#047857] hover:underline">Clear dates</button>
        <button type="button" onClick={() => setAttempt(value => value + 1)} className="rounded-lg px-2 py-2.5 text-[#047857] hover:underline">Refresh report</button>
      </form>
      <p className="mt-3 text-sm text-[#526B82]">Status counts use creation dates and show current status. Review and investment activity use decision and purchase dates.</p>
      {!current && <p role="status" className="mt-5 text-sm text-[#526B82]">Loading platform report…</p>}
      {current?.error && <div role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">
        {current.error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-bold underline">Try again</button>
      </div>}
      {current?.report && <Overview report={current.report} />}
    </main>
  </div>;
}
