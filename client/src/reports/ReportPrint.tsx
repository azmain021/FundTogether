import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../api/client';
import { getReportsOverview, type InvestmentDay, type ReportsOverview } from '../api/reports';
import { RankedBars } from './DashboardCharts';
import { campaignStatusRows, datesBetween, verificationLabel, type RankedRow } from './dashboard-data';
import { formatAge, formatPercent, formatVirtualTaka, numberFormat, reportLabel } from './report-format';

const MAX_BARS = 62;
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const stamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
const utcDay = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00Z`);
// Open-ended ranges end on today's date in Dhaka, where admins work.
const dhakaToday = (generatedAt: string) => new Date(new Date(generatedAt).getTime() + 6 * 3_600_000).toISOString().slice(0, 10);

type Bucket = { label: string; from: string; to: string; amount: number; count: number };

/** Daily buckets across the report range; long ranges are grouped into weeks so bars stay readable. */
function buckets(report: ReportsOverview): Bucket[] {
  const days = report.investments.daily;
  const first = report.range.from?.slice(0, 10) ?? days[0]?.date;
  const last = report.range.to?.slice(0, 10) ?? dhakaToday(report.generatedAt);
  if (!first || first > last) return [];
  const byDate = new Map(days.map(day => [day.date, day]));
  const dates = datesBetween(first, last);
  const size = Math.ceil(dates.length / MAX_BARS);
  const result: Bucket[] = [];
  for (let index = 0; index < dates.length; index += size) {
    const slice = dates.slice(index, index + size);
    const values = slice.map(date => byDate.get(date)).filter((day): day is InvestmentDay => Boolean(day));
    result.push({
      label: size === 1 ? shortDate.format(utcDay(slice[0])) : `Week of ${shortDate.format(utcDay(slice[0]))}`,
      from: slice[0], to: slice[slice.length - 1],
      amount: values.reduce((sum, day) => sum + Number(day.amount), 0),
      count: values.reduce((sum, day) => sum + day.count, 0),
    });
  }
  return result;
}

function rangeLabel(report: ReportsOverview) {
  const { from, to } = report.range;
  if (from && to) return `${longDate.format(utcDay(from))} – ${longDate.format(utcDay(to))}`;
  if (from) return `${longDate.format(utcDay(from))} – ${longDate.format(utcDay(dhakaToday(report.generatedAt)))}`;
  if (to) return `All activity to ${longDate.format(utcDay(to))}`;
  return `All activity to ${longDate.format(utcDay(dhakaToday(report.generatedAt)))}`;
}

// # Report document
function ReportDocument({ report }: { report: ReportsOverview }) {
  const series = useMemo(() => buckets(report), [report]);
  const peak = Math.max(0, ...series.map(bucket => bucket.amount));
  const weekly = series.length > 0 && series[0].from !== series[0].to;
  const businessTotal = report.businesses.reduce((sum, row) => sum + row.count, 0);
  const campaignTotal = report.campaigns.reduce((sum, row) => sum + row.count, 0);
  const average = report.investments.count ? BigInt(report.investments.amount) / BigInt(report.investments.count) : undefined;
  const sectorTotal = report.topSectors.reduce((sum, row) => sum + Number(row.amount), 0);
  const reviewed = report.campaignReviews.approved + report.campaignReviews.rejected;

  const figures = [
    ['Virtual purchase volume', formatVirtualTaka(report.investments.amount), `${numberFormat.format(report.investments.count)} confirmed purchases`],
    ['Average purchase', average === undefined ? '—' : formatVirtualTaka(average.toString()), 'Volume divided by purchases'],
    ['Active investors', numberFormat.format(report.activeInvestors), 'Made at least one purchase'],
    ['Campaigns created', numberFormat.format(campaignTotal), `${numberFormat.format(report.campaigns.find(row => row.status === 'active')?.count ?? 0)} live now`],
    ['Businesses registered', numberFormat.format(businessTotal), `${numberFormat.format(report.businesses.find(row => row.status === 'approved')?.count ?? 0)} verified`],
    ['Applications waiting', numberFormat.format(report.backlog.pendingCount), report.backlog.oldestPendingAgeMs == null ? 'None waiting' : `Oldest ${formatAge(report.backlog.oldestPendingAgeMs)}`],
    ['Campaign approval rate', formatPercent(report.campaignReviews.approvalRate), `${numberFormat.format(report.campaignReviews.approved)} of ${numberFormat.format(reviewed)} reviews`],
    ['Application turnaround', formatAge(report.backlog.averageTurnaroundMs), `${numberFormat.format(report.backlog.decidedCount)} decision${report.backlog.decidedCount === 1 ? '' : 's'}`],
  ];

  const verificationRows: RankedRow[] = report.businesses.map(row => ({ key: row.status, label: verificationLabel(row.status), value: row.count, display: numberFormat.format(row.count) }));
  const sectorRows: RankedRow[] = report.topSectors.map(row => ({
    key: row.sector, label: reportLabel(row.sector), value: Number(row.amount),
    display: `${formatVirtualTaka(row.amount)} · ${sectorTotal ? Math.round(Number(row.amount) / sectorTotal * 100) : 0}%`,
  }));

  return <article className="report-sheet">
    <header className="report-masthead">
      <p className="report-brand"><img src="/favicon.svg" alt="" width="22" height="22" />FundTogether</p>
      <div className="report-title-row">
        <div>
          <h1>Platform report</h1>
          <p className="report-range">{rangeLabel(report)} <span>(UTC)</span></p>
        </div>
        <p className="report-generated">Generated {stamp.format(new Date(report.generatedAt))} Dhaka time</p>
      </div>
      <p className="report-method">All amounts are virtual taka in FundTogether's simulated marketplace. Status counts use creation dates and show current status; review and purchase figures use decision and purchase dates.</p>
    </header>

    <section className="report-section" aria-labelledby="report-summary">
      <h2 id="report-summary">Summary</h2>
      <dl className="report-figures">
        {figures.map(([label, value, detail]) => <div key={label}><dt>{label}</dt><dd className="report-figure-value">{value}</dd><dd className="report-figure-detail">{detail}</dd></div>)}
      </dl>
      {report.financial && <dl className="report-figures mt-4">
        {([
          ['Settled funding', report.financial.settledFunding], ['Refunded principal', report.financial.refundedPrincipal],
          ['Recovered principal', report.financial.recoveredPrincipal], ['Actual investment returns', report.financial.actualReturns],
          ['Approved simulated deposits', report.financial.approvedDeposits],
        ]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="report-figure-value">{formatVirtualTaka(value)}</dd></div>)}
      </dl>}
    </section>

    <section className="report-section" aria-labelledby="report-volume">
      <div className="report-section-head">
        <h2 id="report-volume">Virtual purchase volume{weekly ? ' by week' : ' by day'}</h2>
        {peak > 0 && <p>Peak {formatVirtualTaka(String(peak))}</p>}
      </div>
      {peak === 0 ? <p className="report-empty">No confirmed purchases in this period.</p> : <figure className="report-chart">
        <div className="report-bars" role="img" aria-label={`Bar chart of virtual purchase volume ${weekly ? 'by week' : 'by day'}. The table of totals follows.`}>
          {series.map(bucket => <span key={bucket.from} style={{ height: `${bucket.amount / peak * 100}%` }} />)}
        </div>
        <div className="report-axis" aria-hidden="true">
          <span>{series[0].label}</span>
          <span>{series[Math.floor(series.length / 2)].label}</span>
          <span>{series[series.length - 1].label}</span>
        </div>
      </figure>}
    </section>

    <div className="report-columns">
      <section className="report-section" aria-labelledby="report-campaigns">
        <h2 id="report-campaigns">Campaigns by status</h2>
        <RankedBars rows={campaignStatusRows(report)} caption="Campaigns in each status" empty="No campaigns were created in this period." />
      </section>
      <section className="report-section" aria-labelledby="report-businesses">
        <h2 id="report-businesses">Business verification</h2>
        <RankedBars rows={verificationRows} caption="Businesses in each verification status" empty="No businesses were created in this period." />
      </section>
    </div>

    <div className="report-columns">
      <section className="report-section" aria-labelledby="report-reviews">
        <h2 id="report-reviews">Campaign review outcomes</h2>
        <table className="report-table">
          <thead><tr><th scope="col">Decision</th><th scope="col">Reviews</th><th scope="col">Share</th></tr></thead>
          <tbody>
            <tr><th scope="row">Approved</th><td>{numberFormat.format(report.campaignReviews.approved)}</td><td>{formatPercent(report.campaignReviews.approvalRate)}</td></tr>
            <tr><th scope="row">Rejected</th><td>{numberFormat.format(report.campaignReviews.rejected)}</td><td>{formatPercent(report.campaignReviews.rejectionRate)}</td></tr>
          </tbody>
        </table>
      </section>
      <section className="report-section" aria-labelledby="report-backlog">
        <h2 id="report-backlog">Application backlog</h2>
        {report.backlog.byStatus.length ? <table className="report-table">
          <thead><tr><th scope="col">Review status</th><th scope="col">Waiting</th><th scope="col">Oldest</th></tr></thead>
          <tbody>{report.backlog.byStatus.map(row => <tr key={row.status}>
            <th scope="row">{reportLabel(row.status)}</th><td>{numberFormat.format(row.count)}</td><td>{formatAge(row.oldestAgeMs)}</td>
          </tr>)}</tbody>
        </table> : <p className="report-empty">No applications are waiting for review.</p>}
        <p className="report-note">Average turnaround {formatAge(report.backlog.averageTurnaroundMs)} across {numberFormat.format(report.backlog.decidedCount)} final decision{report.backlog.decidedCount === 1 ? '' : 's'}.</p>
      </section>
    </div>

    <section className="report-section" aria-labelledby="report-sectors">
      <h2 id="report-sectors">Virtual funding by sector</h2>
      <RankedBars rows={sectorRows} caption="Virtual taka raised in each sector, with its share" empty="No sector received virtual funding in this period." />
    </section>

    {peak > 0 && <section className="report-section report-section-flow" aria-labelledby="report-daily">
      <h2 id="report-daily">{weekly ? 'Weekly' : 'Daily'} totals</h2>
      <table className="report-table report-table-long">
        <thead><tr><th scope="col">{weekly ? 'Week starting (UTC)' : 'Date (UTC)'}</th><th scope="col">Purchases</th><th scope="col">Virtual volume</th></tr></thead>
        <tbody>{series.filter(bucket => bucket.count).map(bucket => <tr key={bucket.from}>
          <th scope="row">{longDate.format(utcDay(bucket.from))}</th><td>{numberFormat.format(bucket.count)}</td><td>{formatVirtualTaka(String(bucket.amount))}</td>
        </tr>)}</tbody>
      </table>
    </section>}

  </article>;
}

// # Page
export default function ReportPrint() {
  const [params] = useSearchParams();
  const query = useMemo(() => {
    const next = new URLSearchParams();
    for (const key of ['from', 'to']) { const value = params.get(key); if (value) next.set(key, value); }
    return next.toString();
  }, [params]);
  const autoPrint = params.get('print') === '1';
  const [result, setResult] = useState<{ report?: ReportsOverview; error?: string }>();
  const printed = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    getReportsOverview(query, controller.signal).then(report => {
      if (!controller.signal.aborted) setResult({ report });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setResult({ error: error instanceof ApiError && error.details.length ? error.details.join(' ') : error instanceof Error ? error.message : 'Could not load the report.' });
    });
    return () => controller.abort();
  }, [query]);

  const report = result?.report;
  useEffect(() => {
    if (!report) return;
    const previous = document.title;
    // The browser suggests this as the PDF file name.
    document.title = `FundTogether platform report ${report.range.from?.slice(0, 10) ?? 'all'} to ${report.range.to?.slice(0, 10) ?? dhakaToday(report.generatedAt)}`;
    if (autoPrint && !printed.current) {
      printed.current = true;
      void document.fonts.ready.then(() => window.setTimeout(() => window.print(), 150));
    }
    return () => { document.title = previous; };
  }, [report, autoPrint]);

  return <div className="report-page">
    <div className="report-toolbar">
      <Link to={`/admin/reports${query ? `?${query}` : ''}`} className="capital-link">Back to reports</Link>
      <button type="button" className="capital-button capital-action" disabled={!report} onClick={() => window.print()}>Save as PDF</button>
    </div>
    {!result && <p role="status" className="report-status">Preparing the report…</p>}
    {result?.error && <p role="alert" className="report-status">{result.error}</p>}
    {report && <ReportDocument report={report} />}
  </div>;
}
