import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnalyticsFilters, AnalyticsHistory, AnalyticsReport, AnalyticsReportRow } from '../api/analytics';
import { generateAnalyticsReport, getAnalyticsReport, listAnalyticsReports } from '../api/analytics';
import AnalyticsMetricsView from './AnalyticsMetricsView';
import { analyticsButton, analyticsError, analyticsLink, analyticsPanel, formatAnalyticsDate, formatAnalyticsTime } from './analytics-display';

const reportStatuses: Record<AnalyticsReportRow['status'], string> = {
  generated: 'Ready',
  generating: 'Generating',
  failed: 'Failed',
};

function dateSpan(range: AnalyticsReportRow['range']) {
  return range.from === range.to ? formatAnalyticsDate(range.from) : `${formatAnalyticsDate(range.from)} – ${formatAnalyticsDate(range.to)}`;
}

function ReportDetail({ reportId, updateHistory }: { reportId: string; updateHistory: () => void }) {
  const [report, setReport] = useState<AnalyticsReport>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasPending = false;
    async function load() {
      try {
        const result = await getAnalyticsReport(reportId, controller.signal);
        if (controller.signal.aborted) return;
        setReport(result);
        setError('');
        if (result.status === 'generating') {
          wasPending = true;
          timer = setTimeout(() => void load(), 1800);
        } else if (wasPending) {
          updateHistory();
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(analyticsError(failure));
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [reportId, retry, updateHistory]);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return <section className={analyticsPanel} aria-labelledby="saved-report">
    <h2 ref={heading} tabIndex={-1} id="saved-report" className="text-xl font-semibold outline-none">Saved report</h2>
    {!report && !error && <p className="mt-3 text-sm text-muted" role="status">Loading report…</p>}
    {error && <p className="mt-3 text-sm text-error-text" role="alert">{error}{' '}<button type="button" className={analyticsLink} onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
    {report && <>
      <p className="mt-2 text-sm font-semibold">{dateSpan(report.range)} · {report.metrics.campaignId ? report.metrics.campaigns[0]?.title : 'All campaigns'}</p>
      <p className="mt-1 text-sm text-muted">
        {report.generatedAt ? 'Generated' : 'Requested'} {formatAnalyticsTime(report.generatedAt ?? report.requestedAt)} Dhaka time · {report.model}
      </p>
      {report.status === 'generating' && <p className="mt-4 text-sm text-muted" role="status">Generating the report…</p>}
      {report.status === 'failed' && <p className="mt-4 text-sm text-error-text" role="status">Insights could not be generated. You can generate another report using the selected filters.</p>}
      {!!report.insights && <div className="mt-5 border-t border-divider pt-4">
        <p className="max-w-[65ch] leading-7 wrap-anywhere">{report.insights.summary}</p>
        {([
          ['Highlights', report.insights.highlights],
          ['Concerns', report.insights.concerns],
          ['Suggestions', report.insights.suggestions],
        ] as const).filter(([, lines]) => lines.length > 0).map(([label, lines]) => (
          <div key={label} className="mt-5 max-w-[65ch]">
            <h3 className="font-semibold">{label}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 leading-6 text-muted">
              {lines.map((line, index) => <li key={index} className="wrap-anywhere">{line}</li>)}
            </ul>
          </div>
        ))}
      </div>}
      <details className="mt-4 border-t border-divider pt-3">
        <summary className={`w-fit cursor-pointer py-2 text-sm ${analyticsLink}`}>View saved metrics</summary>
        <p className="my-4 text-sm text-muted">Metrics captured {formatAnalyticsTime(report.metrics.asOf)} Dhaka time.</p>
        <AnalyticsMetricsView metrics={report.metrics} snapshot />
      </details>
    </>}
  </section>;
}

type Props = {
  businessId: string;
  filters: AnalyticsFilters;
  aiAvailable: boolean | undefined;
  hasCampaigns: boolean;
  reportId: string | null;
  openReport: (id: string) => void;
};

export default function AnalyticsInsightsView({ businessId, filters, aiAvailable, hasCampaigns, reportId, openReport }: Props) {
  const [history, setHistory] = useState<AnalyticsHistory>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const [generation, setGeneration] = useState<{ pending: boolean; notice?: string; error?: string }>({ pending: false });
  const request = useRef<AbortController | null>(null);
  const updateHistory = useCallback(() => {
    setCursor(null);
    setHistoryRevision(revision => revision + 1);
  }, []);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    listAnalyticsReports(businessId, cursor, controller.signal).then(data => {
      if (!controller.signal.aborted) {
        setHistory(data);
        setHistoryError('');
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setHistoryError(analyticsError(error));
    });
    return () => controller.abort();
  }, [businessId, cursor, historyRevision]);

  async function generate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setGeneration({ pending: true });
    try {
      const { report, reused } = await generateAnalyticsReport(businessId, filters, controller.signal);
      if (controller.signal.aborted) return;
      openReport(report.id);
      updateHistory();
      setGeneration({
        pending: false,
        notice: report.status === 'generated' ? reused ? 'Opened an existing report for these metrics.' : 'Report saved.' : undefined,
      });
    } catch (error) {
      if (!controller.signal.aborted) setGeneration({ pending: false, error: analyticsError(error) });
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  return <div className="grid gap-5 lg:gap-6">
    <section className={analyticsPanel} aria-labelledby="ai-insights">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="ai-insights" className="text-xl font-semibold">AI insights</h2>
          <p className="mt-2 text-sm text-muted">AI-generated explanation of simulated data.</p>
          <p className="mt-1 text-sm text-muted">New reports use the selected dates and campaign. Up to five attempts each day for your business.</p>
        </div>
        <button type="button" className={analyticsButton} onClick={() => void generate()} disabled={generation.pending || !hasCampaigns || !aiAvailable}>
          {generation.pending ? 'Generating…' : 'Generate insights'}
        </button>
      </div>
      {aiAvailable !== undefined && !hasCampaigns && <p className="mt-3 text-sm text-muted">Select a campaign with available metrics to generate a report.</p>}
      {aiAvailable === false && <p className="mt-3 text-sm text-muted">AI generation is unavailable. You can still open saved reports and view live metrics.</p>}
      {generation.pending && <p className="mt-3 text-sm text-muted" role="status">Creating a report. This can take a few seconds.</p>}
      {generation.notice && <p className="mt-3 text-sm text-primary" role="status">{generation.notice}</p>}
      {generation.error && <p className="mt-3 text-sm text-error-text" role="alert">{generation.error}</p>}
    </section>

    {reportId && <ReportDetail key={reportId} reportId={reportId} updateHistory={updateHistory} />}

    <section className={analyticsPanel} aria-labelledby="report-history">
      <h2 id="report-history" className="text-xl font-semibold">Report history</h2>
      {!history && !historyError && <p className="mt-3 text-sm text-muted" role="status">Loading report history…</p>}
      {historyError && <p className="mt-3 text-sm text-error-text" role="alert">{historyError}{' '}<button type="button" className={analyticsLink} onClick={() => setHistoryRevision(value => value + 1)}>Try again</button></p>}
      {history?.items.length === 0 && <p className="mt-3 text-sm text-muted">There are no saved reports yet.</p>}
      {!!history?.items.length && <ul className="mt-3 divide-y divide-divider border-y border-divider">
        {history.items.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3 text-sm">
          <div className="min-w-0">
            <p className="font-semibold wrap-anywhere">{dateSpan(item.range)} · {item.campaignTitle ?? (item.campaignId ? 'Single campaign' : 'All campaigns')}</p>
            <p className="mt-1 text-muted">{reportStatuses[item.status]} · {formatAnalyticsTime(item.generatedAt ?? item.requestedAt)}</p>
          </div>
          <button type="button" className={`min-h-11 ${analyticsLink}`} aria-current={item.id === reportId ? 'true' : undefined} onClick={() => {
            if (item.id === reportId) document.getElementById('saved-report')?.focus();
            else openReport(item.id);
          }}>
            Open report<span className="sr-only"> for {dateSpan(item.range)}, {reportStatuses[item.status].toLowerCase()}</span>
          </button>
        </li>)}
      </ul>}
      {(cursor || history?.next) && <div className="mt-3 flex flex-wrap gap-4">
        {cursor && <button type="button" className={`min-h-11 text-sm ${analyticsLink}`} onClick={() => { setHistory(undefined); setCursor(null); }}>Newest reports</button>}
        {history?.next && <button type="button" className={`min-h-11 text-sm ${analyticsLink}`} onClick={() => { setCursor(history.next); setHistory(undefined); }}>Older reports</button>}
      </div>}
    </section>
  </div>;
}
