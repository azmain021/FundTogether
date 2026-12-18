import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getAnalyticsMetrics, type AnalyticsMetrics } from '../api/analytics';
import { getMyBusiness } from '../api/businesses';
import { listMyCampaigns } from '../api/campaigns';
import { getRegistrationStatus, type RegistrationStatus } from '../api/onboarding';
import type { Business, Campaign } from '../api/types';
import { defaultAnalyticsDates } from '../analytics/analytics-display';
import SiteHeader from '../layout/SiteHeader';
import { documentLabel } from '../onboarding/document-options';
import { CampaignProgressList, DailyVolumeChart, DashboardPanel, PanelMessage, RankedBars, StatStrip, type Stat } from '../reports/DashboardCharts';
import { RECENT_DAYS, changeText, datesBetween, previousWindow, type RankedRow } from '../reports/dashboard-data';
import { formatVirtualTaka, numberFormat, reportLabel } from '../reports/report-format';
import FinancialOverview from '../reports/FinancialOverview';

const nextStep = {
  draft: { status: 'Draft', to: '/business/documents', label: 'Continue verification' },
  pending: { status: 'Under review', to: '/business/review-status', label: 'View application' },
  changes_requested: { status: 'Changes requested', to: '/business/review-status', label: 'View requested changes' },
  rejected: { status: 'Rejected', to: '/business/review-status', label: 'View review decision' },
  approved: { status: 'Verified', to: '/business/campaigns', label: 'Manage campaigns' },
} satisfies Record<Business['verificationStatus'], { status: string; to: string; label: string }>;

const verificationSteps = ['Business profile', 'Documents', 'Admin review', 'Verified'] as const;
const stepIndex: Record<Business['verificationStatus'], number> = { draft: 1, changes_requested: 1, rejected: 2, pending: 2, approved: 3 };
const endingWindowMs = 7 * 86_400_000;
const shortDate = new Intl.DateTimeFormat('en-BD', { month: 'short', day: 'numeric', timeZone: 'Asia/Dhaka' });

type Workspace = {
  campaigns?: Campaign[];
  metrics?: AnalyticsMetrics;
  previous?: AnalyticsMetrics;
  registration?: RegistrationStatus;
  partial: boolean;
  loadedAt: number;
};

type Result = { business: Business | null; workspace?: Workspace } | { error: string };

function settled<T>(result: PromiseSettledResult<T>) {
  return result.status === 'fulfilled' ? result.value : undefined;
}

// # Page
export default function BusinessOwnerHome() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const [range] = useState(defaultAnalyticsDates);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      const business = await getMyBusiness(signal);
      if (!business) return { business };
      const approved = business.verificationStatus === 'approved';
      const before = previousWindow(datesBetween(range.from, range.to));
      const [campaigns, metrics, previous, registration] = await Promise.allSettled([
        listMyCampaigns(undefined, signal),
        approved ? getAnalyticsMetrics(business._id, { ...range, campaignId: '' }, signal) : Promise.resolve(undefined),
        approved ? getAnalyticsMetrics(business._id, { ...before, campaignId: '' }, signal) : Promise.resolve(undefined),
        approved ? Promise.resolve(undefined) : getRegistrationStatus(business._id, signal),
      ]);
      const workspace = { campaigns: settled(campaigns), metrics: settled(metrics), previous: settled(previous), registration: settled(registration) };
      return { business, workspace: { ...workspace, partial: [campaigns, metrics, previous, registration].some(item => item.status === 'rejected'), loadedAt: Date.now() } };
    })().then(value => {
      if (!signal.aborted) setResult(value);
    }).catch((cause: unknown) => {
      if (!signal.aborted) setResult({ error: cause instanceof Error ? cause.message : 'Could not load your business.' });
    });
    return () => controller.abort();
  }, [attempt, range]);

  const retry = () => { setResult(undefined); setAttempt(previous => previous + 1); };
  const business = result && 'business' in result ? result.business : undefined;
  const workspace = result && 'workspace' in result ? result.workspace : undefined;
  const step = business ? nextStep[business.verificationStatus] : undefined;
  const approved = business?.verificationStatus === 'approved';

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container admin-overview">
        <header className="admin-overview-heading">
          <div className="min-w-0">
            <h1 className="dashboard-title">Business overview</h1>
            {business && step && <p className="dashboard-subtitle flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-ink wrap-anywhere">{business.officialName}</span>
              <span className="owner-status" data-verified={approved}>{step.status}</span>
              <span>{reportLabel(business.sector)} · {business.district}</span>
            </p>}
          </div>
          {business && <div className="flex flex-wrap gap-2">
            {approved && <Link to="/business/campaigns/new" className="capital-button capital-action">New campaign</Link>}
            <Link to="/business/profile" className="capital-button">View profile</Link>
          </div>}
        </header>

        {!result && <p role="status" className="text-muted">Loading your business…</p>}
        {result && 'error' in result && <div role="alert" className="admin-overview-alert">
          <p>{result.error}</p>
          <button type="button" onClick={retry} className="capital-button mt-3">Try again</button>
        </div>}
        {workspace?.partial && <p role="alert" className="admin-overview-alert">
          Some figures could not be loaded. <button type="button" onClick={retry} className="capital-link">Reload the overview</button>
        </p>}

        {business === null && <section className="admin-panel max-w-2xl p-5 sm:p-6">
          <h2 className="text-xl font-bold">Set up your business profile</h2>
          <p className="mt-2 text-muted">Add your business details to start verification.</p>
          <Link to="/business/profile" className="capital-button capital-action mt-4">Set up profile</Link>
        </section>}

        {business && workspace && !approved && <VerificationPanel business={business} registration={workspace.registration} />}
        {business && workspace && approved && <OwnerDashboard workspace={workspace} range={range} />}
      </main>
    </div>
  );
}

// # Verification progress (before approval)
function VerificationPanel({ business, registration }: { business: Business; registration?: RegistrationStatus }) {
  const step = nextStep[business.verificationStatus];
  const current = stepIndex[business.verificationStatus];
  const eligibility = registration?.eligibility;
  const missing = eligibility ? [
    ...eligibility.missingDocuments.map(type => `Upload ${documentLabel(type)}`),
    ...eligibility.rejectedDocuments.map(type => `Replace ${documentLabel(type)}`),
    ...eligibility.missingFields.map(field => `Complete ${reportLabel(field).toLowerCase()}`),
  ] : [];
  const uploaded = registration?.documents.filter(document => document.isCurrent).length;

  return <section className="admin-panel" aria-labelledby="verification-heading">
    <div className="admin-panel-heading"><h2 id="verification-heading">Verification</h2></div>
    <ol className="owner-steps">
      {verificationSteps.map((label, index) => <li key={label} data-state={index < current ? 'done' : index === current ? 'current' : 'todo'}
        aria-current={index === current ? 'step' : undefined}>
        <span className="owner-step-mark" aria-hidden="true">{index < current ? '' : index + 1}</span>
        <span>{label}{index < current && <span className="sr-only"> (complete)</span>}</span>
      </li>)}
    </ol>
    <div className="admin-chart">
      <p className="font-semibold">{business.verificationStatus === 'pending'
        ? 'An administrator is reviewing your application. You can publish campaigns once your business is verified.'
        : business.verificationStatus === 'rejected'
          ? 'Your application was not approved. Read the decision to see what to change.'
          : 'Finish your application to unlock campaigns.'}</p>
      {uploaded !== undefined && <p className="mt-1 text-sm text-muted">{numberFormat.format(uploaded)} document{uploaded === 1 ? '' : 's'} on file</p>}
      {missing.length > 0 && <ul className="owner-todo mt-3" role="list">{missing.map(item => <li key={item}>{item}</li>)}</ul>}
      <Link to={step.to} className="capital-button capital-action mt-4">{step.label}</Link>
    </div>
  </section>;
}

// # Dashboard (verified businesses)
function OwnerDashboard({ workspace, range }: { workspace: Workspace; range: { from: string; to: string } }) {
  const { campaigns, metrics, previous } = workspace;
  const totals = metrics?.totals;
  const raisedAllTime = metrics?.campaigns.reduce((sum, campaign) => sum + BigInt(campaign.funded), 0n);
  const live = campaigns?.filter(campaign => campaign.status === 'active').length;
  const funded = campaigns?.filter(campaign => campaign.status === 'funded').length;
  const conversion = metrics?.watchlist.conversionPercent;

  const stats: Stat[] = [
    { label: 'Total virtual funds raised', value: raisedAllTime === undefined ? '—' : formatVirtualTaka(raisedAllTime.toString()), detail: 'All published campaigns' },
    { label: `Raised, last ${RECENT_DAYS} days`, value: totals ? formatVirtualTaka(totals.amount) : '—',
      detail: totals && previous && changeText(Number(totals.amount), Number(previous.totals.amount)) },
    { label: `Units sold, last ${RECENT_DAYS} days`, value: totals ? numberFormat.format(totals.units) : '—',
      detail: totals && `${numberFormat.format(totals.purchases)} purchase${totals.purchases === 1 ? '' : 's'}` },
    { label: 'Investors', value: totals ? numberFormat.format(totals.uniqueInvestors) : '—',
      detail: totals && `${numberFormat.format(totals.repeatInvestors)} bought more than once` },
    { label: 'Average purchase', value: totals?.average ? formatVirtualTaka(totals.average) : '—',
      detail: totals?.median && `Median ${formatVirtualTaka(totals.median)}` },
    { label: 'Largest purchase', value: totals?.largest ? formatVirtualTaka(totals.largest) : '—', detail: `Last ${RECENT_DAYS} days` },
    { label: 'Watchlist saves', value: metrics ? numberFormat.format(metrics.watchlist.saved) : '—',
      detail: conversion != null && `${Math.round(conversion)}% went on to buy` },
    { label: 'Live campaigns', value: live === undefined ? '—' : numberFormat.format(live),
      detail: funded !== undefined && `${numberFormat.format(funded)} fully funded · ${numberFormat.format(campaigns!.length)} in total` },
  ];

  const statusRows: RankedRow[] = campaigns ? Object.entries(campaigns.reduce<Record<string, number>>((counts, campaign) => {
    counts[campaign.status] = (counts[campaign.status] ?? 0) + 1;
    return counts;
  }, {})).map(([status, count]) => ({ key: status, label: reportLabel(status), value: count, display: numberFormat.format(count) })) : [];

  const progress = metrics?.campaigns.map(campaign => ({
    id: campaign.id, title: campaign.title, percent: campaign.fundedPercent,
    summary: `${formatVirtualTaka(campaign.funded)} of ${formatVirtualTaka(campaign.target)} · ${reportLabel(campaign.status)}`,
  })).sort((a, b) => b.percent - a.percent);

  const periodRows: RankedRow[] = metrics?.campaigns.map(campaign => ({
    key: campaign.id, label: campaign.title, value: Number(campaign.period.amount),
    display: formatVirtualTaka(campaign.period.amount),
  })) ?? [];

  return <>
    <StatStrip label="Business figures" stats={stats} />
    <FinancialOverview role="business_owner" />

    <div className="dashboard-grid">
      <DashboardPanel id="owner-volume" title={`Funds raised, last ${RECENT_DAYS} days`} span={2} link={{ to: '/business/analytics', label: 'Analytics' }}>
        {metrics ? <DailyVolumeChart unit="purchase" dates={datesBetween(range.from, range.to)}
          previous={previous && { amount: Number(previous.totals.amount), count: previous.totals.purchases }}
          daily={metrics.daily.map(day => ({ date: day.date, amount: day.amount, count: day.purchases }))} /> : <Unavailable label="Daily funding" />}
      </DashboardPanel>

      <DashboardPanel id="owner-attention" title="Needs attention">
        {campaigns ? <AttentionList campaigns={campaigns} now={workspace.loadedAt} /> : <Unavailable label="Campaign tasks" />}
      </DashboardPanel>

      <DashboardPanel id="owner-progress" title="Funding progress" link={{ to: '/business/campaigns', label: 'Campaigns' }}>
        {progress ? <CampaignProgressList campaigns={progress} hrefFor={campaign => `/business/campaigns/${campaign.id}`}
          empty="Publish a campaign to see its funding progress here." /> : <Unavailable label="Campaign progress" />}
      </DashboardPanel>

      <DashboardPanel id="owner-period" title={`Raised by campaign, last ${RECENT_DAYS} days`}>
        {metrics ? <RankedBars rows={periodRows} caption={`Virtual taka raised by each campaign in the last ${RECENT_DAYS} days`}
          empty={`No campaign raised funds in the last ${RECENT_DAYS} days.`} /> : <Unavailable label="Campaign funding" />}
      </DashboardPanel>

      <DashboardPanel id="owner-status" title="Campaigns by status">
        {campaigns ? <RankedBars rows={statusRows} caption="Number of your campaigns in each status" empty="You have not created a campaign yet." /> : <Unavailable label="Campaign status" />}
      </DashboardPanel>
    </div>
  </>;
}

function Unavailable({ label }: { label: string }) {
  return <PanelMessage>{label} is unavailable right now.</PanelMessage>;
}

// # Campaign tasks
function AttentionList({ campaigns, now }: { campaigns: Campaign[]; now: number }) {
  const tasks = campaigns.flatMap(campaign => {
    const href = `/business/campaigns/${campaign._id}`;
    if (campaign.status === 'rejected') return [{ campaign, href, priority: 0, label: 'Revise and resubmit', detail: campaign.latestReview?.feedback || 'An administrator asked for changes.' }];
    if (campaign.status === 'draft') return [{ campaign, href, priority: 1, label: 'Submit for review', detail: 'Draft not yet submitted' }];
    if (campaign.status === 'approved') return [{ campaign, href, priority: 2, label: 'Approved', detail: campaign.startsAt ? `Opens ${shortDate.format(new Date(campaign.startsAt))}` : 'Ready to open' }];
    if (campaign.status === 'pending_review') return [{ campaign, href, priority: 3, label: 'Awaiting review', detail: campaign.submittedAt ? `Submitted ${shortDate.format(new Date(campaign.submittedAt))}` : 'Submitted' }];
    if (campaign.status === 'active' && campaign.endsAt && Date.parse(campaign.endsAt) - now < endingWindowMs) {
      return [{ campaign, href, priority: 1, label: 'Ending soon', detail: `Closes ${shortDate.format(new Date(campaign.endsAt))} · ${numberFormat.format(campaign.remainingUnits)} units left` }];
    }
    return [];
  }).sort((a, b) => a.priority - b.priority).slice(0, 6);

  if (!tasks.length) return <p className="admin-chart-empty">Nothing needs your attention. New reviews and closing campaigns will appear here.</p>;
  return <ul className="admin-overview-list" role="list">
    {tasks.map(task => <li key={task.campaign._id}>
      <Link className="admin-queue-row" to={task.href}>
        <div><h3 className="wrap-anywhere">{task.campaign.title}</h3><p>{task.detail}</p></div>
        <span className="admin-queue-count" data-pending={task.priority < 2}>{task.label}</span>
        <span className="admin-queue-arrow" aria-hidden="true" />
      </Link>
    </li>)}
  </ul>;
}
