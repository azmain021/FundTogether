import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { getAnalyticsMetrics } from '../api/analytics';
import type { AnalyticsFilters, AnalyticsMetrics } from '../api/analytics';
import { getMyBusiness } from '../api/businesses';
import { listMyCampaigns } from '../api/campaigns';
import type { Business, Campaign } from '../api/types';
import AccountLinks from '../auth/AccountLinks';
import AnalyticsInsightsView from './AnalyticsInsightsView';
import AnalyticsMetricsView from './AnalyticsMetricsView';
import { analyticsButton, analyticsControl, analyticsError, analyticsLink, analyticsPanel, defaultAnalyticsDates, formatAnalyticsTime } from './analytics-display';

function AnalyticsFilterForm({ filters, campaigns, onApply, maxDate }: {
  filters: AnalyticsFilters;
  campaigns: Campaign[];
  onApply: (next: AnalyticsFilters) => void;
  maxDate: string;
}) {
  const [draft, setDraft] = useState(filters);
  const changed = draft.from !== filters.from || draft.to !== filters.to || draft.campaignId !== filters.campaignId;

  return <form className={`grid gap-3 sm:grid-cols-[1fr_1fr_1.5fr_auto] sm:items-end ${analyticsPanel}`} aria-label="Filter analytics" onSubmit={event => {
    event.preventDefault();
    if (changed) onApply(draft);
  }}>
    <div className="grid min-w-0 grid-cols-2 gap-3 sm:contents">
      <label className="min-w-0 text-sm font-medium">From
        <input type="date" required max={draft.to || maxDate} className={`mt-1.5 block w-full min-w-0 ${analyticsControl}`} value={draft.from} onChange={event => setDraft({ ...draft, from: event.target.value })} />
      </label>
      <label className="min-w-0 text-sm font-medium">To
        <input type="date" required min={draft.from || undefined} max={maxDate} className={`mt-1.5 block w-full min-w-0 ${analyticsControl}`} value={draft.to} onChange={event => setDraft({ ...draft, to: event.target.value })} />
      </label>
    </div>
    <label className="min-w-0 text-sm font-medium">Campaign
      <select className={`mt-1.5 block w-full min-w-0 ${analyticsControl}`} value={draft.campaignId} onChange={event => setDraft({ ...draft, campaignId: event.target.value })}>
        <option value="">All campaigns</option>
        {draft.campaignId && !campaigns.some(campaign => campaign._id === draft.campaignId) && <option value={draft.campaignId}>Unavailable campaign</option>}
        {campaigns.map(campaign => <option key={campaign._id} value={campaign._id}>{campaign.title}</option>)}
      </select>
    </label>
    <button type="submit" className={analyticsButton}>Apply filters</button>
  </form>;
}

export default function BusinessAnalytics() {
  const [search, setSearch] = useSearchParams();
  const [defaults] = useState(defaultAnalyticsDates);
  const [account, setAccount] = useState<{ business: Business | null; campaigns: Campaign[] }>();
  const [accountError, setAccountError] = useState('');
  const [accountRetry, setAccountRetry] = useState(0);
  const [metricsRetry, setMetricsRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; metrics?: AnalyticsMetrics & { aiAvailable: boolean }; error?: string }>();

  const { from, to, campaignId } = { from: search.get('from') || defaults.from, to: search.get('to') || defaults.to, campaignId: search.get('campaignId') ?? '' };
  const insights = search.get('view') === 'insights' || search.has('report');
  const businessId = account?.business?._id;
  const requestKey = JSON.stringify([businessId, from, to, campaignId, metricsRetry]);
  const currentResult = result?.key === requestKey ? result : undefined;
  const metrics = currentResult?.metrics;

  useEffect(() => {
    const restoreTitle = document.title;
    document.title = 'Business analytics | FundTogether';
    document.getElementById('analytics-title')?.focus({ preventScroll: true });
    return () => { document.title = restoreTitle; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getMyBusiness(controller.signal), listMyCampaigns(undefined, controller.signal)]).then(([business, campaigns]) => {
      if (!controller.signal.aborted) {
        setAccount({ business, campaigns: campaigns.filter(campaign => campaign.businessId === business?._id) });
        setAccountError('');
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setAccountError(analyticsError(error));
    });
    return () => controller.abort();
  }, [accountRetry]);

  useEffect(() => {
    if (!businessId) return;
    const controller = new AbortController();
    getAnalyticsMetrics(businessId, { from, to, campaignId }, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key: requestKey, metrics: data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ key: requestKey, error: analyticsError(error) });
    });
    return () => controller.abort();
  }, [businessId, from, to, campaignId, requestKey]);

  function updateSearch(next: Partial<Record<keyof AnalyticsFilters | 'view' | 'report', string>>) {
    setSearch(previous => {
      const params = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(next)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      return params;
    }, { preventScrollReset: true });
  }

  return <div className="min-h-screen bg-canvas text-ink">
    <a href="#analytics-main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-10 focus:bg-white focus:p-3" onClick={event => {
      event.preventDefault();
      document.getElementById('analytics-main')?.focus();
    }}>Skip to analytics</a>
    <header className="border-b border-divider bg-white">
      <div className="mx-auto flex min-h-16 max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8">
        <Link to="/" className="font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">FundTogether</Link>
        <nav className="hidden lg:block" aria-label="Account"><AccountLinks /></nav>
        <details className="relative lg:hidden">
          <summary className={`cursor-pointer list-none font-semibold ${analyticsControl}`}>Account</summary>
          <nav aria-label="Account" className="absolute right-0 z-10 mt-1 min-w-48 rounded-md border border-divider bg-white shadow-sm"><AccountLinks mobile /></nav>
        </details>
      </div>
    </header>

    <main id="analytics-main" tabIndex={-1} className="mx-auto max-w-[1200px] px-4 pt-7 pb-12 md:px-8 md:pt-9">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 id="analytics-title" tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none sm:text-4xl">Business analytics</h1>
          {account?.business && <p className="mt-1.5 text-muted wrap-anywhere">{account.business.officialName} · Virtual funding simulation</p>}
        </div>
        <Link to="/business/campaigns" className={`inline-flex min-h-11 items-center text-sm lg:hidden ${analyticsLink}`}>My campaigns</Link>
      </div>

      {!account && !accountError && <p role="status" className={analyticsPanel}>Loading business analytics…</p>}
      {accountError && <p role="alert" className={`${analyticsPanel} text-error-text`}>{accountError}{' '}<button type="button" className={analyticsLink} onClick={() => setAccountRetry(value => value + 1)}>Try again</button></p>}
      {account && !account.business && <section className={analyticsPanel}>
        <h2 className="text-xl font-semibold">Set up your business profile</h2>
        <p className="mt-2 text-muted">Your business and campaigns provide the data for this page.</p>
        <Link to="/business/profile" className={`mt-4 ${analyticsButton}`}>Open business profile</Link>
      </section>}

      {businessId && account && <>
        <AnalyticsFilterForm key={JSON.stringify([from, to, campaignId])} filters={{ from, to, campaignId }} campaigns={account.campaigns} maxDate={defaults.to}
          onApply={next => updateSearch({ ...next, report: '' })} />
        <nav aria-label="Analytics views" className="mt-4 mb-5 flex items-center gap-6 border-b border-divider">
          {([['Metrics', false], ['AI insights', true]] as const).map(([label, showInsights]) => (
            <button key={label} type="button" aria-current={showInsights === insights ? 'page' : undefined} className="min-h-11 border-b-2 border-transparent px-1 text-sm font-semibold text-muted aria-[current=page]:border-primary aria-[current=page]:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              onClick={() => updateSearch({ view: showInsights ? 'insights' : '', report: showInsights ? search.get('report') ?? '' : '' })}>{label}</button>
          ))}
        </nav>
        {!currentResult && <p role="status" className="mb-4 text-sm text-muted">Loading metrics…</p>}
        {currentResult?.error && <p role="alert" className={`mb-4 ${analyticsPanel} text-sm text-error-text`}>{currentResult.error}{' '}<button type="button" className={analyticsLink} onClick={() => setMetricsRetry(value => value + 1)}>Try again</button></p>}
        {insights
          ? <AnalyticsInsightsView key={JSON.stringify([businessId, from, to, campaignId])} businessId={businessId} filters={{ from, to, campaignId }} aiAvailable={metrics?.aiAvailable} hasCampaigns={Boolean(metrics?.campaigns.length)}
            reportId={search.get('report')} openReport={report => updateSearch({ view: 'insights', report })} />
          : metrics && <>
            <AnalyticsMetricsView metrics={metrics} />
            <p className="mt-4 flex flex-wrap items-center gap-x-4 text-sm text-muted">
              Updated {formatAnalyticsTime(metrics.asOf)} Dhaka time
              <button type="button" className={`min-h-11 ${analyticsLink}`} onClick={() => setMetricsRetry(value => value + 1)}>Refresh metrics</button>
            </p>
          </>}
      </>}
    </main>
  </div>;
}
