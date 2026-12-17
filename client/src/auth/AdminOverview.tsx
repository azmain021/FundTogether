import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getAuditEvents, type AuditPage } from '../api/audit';
import { listPublishedCampaigns } from '../api/campaigns';
import type { MarketplaceCampaignResponse } from '../api/types';
import { getPendingProfileChanges, type PendingProfileChange } from '../api/profile-changes';
import { getReportsOverview, type ReportsOverview, type ReportStatus } from '../api/reports';
import { auditLabel } from '../audit/audit-label';
import { formatCampaignDate } from '../campaigns/campaign-display';
import SiteHeader from '../layout/SiteHeader';
import { formatAge, formatVirtualTaka, numberFormat } from '../reports/report-format';
import { CampaignProgressList, DailyVolumeChart, RankedBars } from '../reports/DashboardCharts';
import { RECENT_DAYS, campaignStatusRows, publishedProgress, recentDates, sectorRows } from '../reports/dashboard-data';

type Snapshot = {
  request: number;
  reports: PromiseSettledResult<ReportsOverview>;
  profileChanges: PromiseSettledResult<PendingProfileChange[]>;
  activity: PromiseSettledResult<AuditPage>;
  recent: PromiseSettledResult<ReportsOverview>;
  campaigns: PromiseSettledResult<MarketplaceCampaignResponse>;
  dates: string[];
};

const countLabel = (count: number | undefined) => count === undefined ? '—' : numberFormat.format(count);
const countStatus = (rows: ReportStatus[] | undefined, status: string) =>
  rows && (rows.find(row => row.status === status)?.count ?? 0);

export default function AdminOverview() {
  const [request, setRequest] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const dates = recentDates();
    void Promise.allSettled([
      getReportsOverview('', signal),
      getPendingProfileChanges(signal),
      getAuditEvents(new URLSearchParams({ page: '1' }), signal),
      getReportsOverview(new URLSearchParams({ from: dates[0] }).toString(), signal),
      listPublishedCampaigns({ sort: 'most_funded', limit: 6 }, signal),
    ]).then(([reports, profileChanges, activity, recent, campaigns]) => {
      if (!signal.aborted) setSnapshot({ request, reports, profileChanges, activity, recent, campaigns, dates });
    });
    return () => controller.abort();
  }, [request]);

  const loading = snapshot?.request !== request;
  const report = snapshot?.reports.status === 'fulfilled' ? snapshot.reports.value : undefined;
  const profiles = snapshot?.profileChanges.status === 'fulfilled' ? snapshot.profileChanges.value : undefined;
  const activity = snapshot?.activity.status === 'fulfilled' ? snapshot.activity.value.items.slice(0, 6) : undefined;
  const recent = snapshot?.recent.status === 'fulfilled' ? snapshot.recent.value : undefined;
  const campaigns = snapshot?.campaigns.status === 'fulfilled' ? snapshot.campaigns.value.items : undefined;
  const unavailable = !loading && (!report || !profiles || !activity || !recent || !campaigns);
  const pending = (label: string) => <p className="admin-chart-empty">{loading ? `Loading ${label}…` : `${label.charAt(0).toUpperCase()}${label.slice(1)} unavailable.`}</p>;

  const metrics = [
    { label: 'Verified businesses', value: countLabel(countStatus(report?.businesses, 'approved')) },
    { label: 'Total campaigns', value: countLabel(report?.campaigns.reduce((total, row) => total + row.count, 0)) },
    { label: 'Confirmed purchases', value: countLabel(report?.investments.count) },
    { label: 'Virtual purchase volume', value: report ? formatVirtualTaka(report.investments.amount) : '—' },
  ];

  const queues = [
    { title: 'Business applications', href: '/admin/applications', count: report?.backlog.pendingCount,
      detail: report?.backlog.oldestPendingAgeMs != null ? `Oldest waiting ${formatAge(report.backlog.oldestPendingAgeMs)}` : 'Submitted or under review' },
    { title: 'Profile changes', href: '/admin/profile-changes', count: profiles?.length, detail: profiles?.[0]?.businessName ?? 'Changes to verified business profiles' },
    { title: 'Campaign reviews', href: '/admin/campaigns?status=pending_review',
      count: countStatus(report?.campaigns, 'pending_review'), detail: 'Submissions awaiting a decision' },
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container admin-overview">
        <header className="admin-overview-heading">
          <div>
            <h1 className="capital-heading">Admin overview</h1>
            {report && <p className="mt-2 text-sm text-muted">Platform metrics updated <time dateTime={report.generatedAt}>{formatCampaignDate(report.generatedAt)}</time> (Dhaka)</p>}
          </div>
          <button type="button" className="capital-button" aria-disabled={loading} onClick={() => { if (!loading) setRequest(value => value + 1); }}>
            {loading && snapshot ? 'Refreshing…' : 'Refresh dashboard'}
          </button>
        </header>

        {loading && <p role="status" className="sr-only">{snapshot ? 'Refreshing dashboard…' : 'Loading dashboard…'}</p>}
        {unavailable && <p role="alert" className="admin-overview-alert">Some dashboard data is unavailable. Refresh the dashboard to try again.</p>}

        <section aria-labelledby="platform-snapshot">
          <div className="admin-panel-heading">
            <h2 id="platform-snapshot">Platform snapshot</h2>
            <Link className="admin-panel-link" to="/admin/reports">View reports</Link>
          </div>
          <dl className="admin-metrics">
            {metrics.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </section>

        <div className="admin-overview-grid admin-funding-grid">
          <section className="admin-panel" aria-labelledby="purchase-volume">
            <div className="admin-panel-heading">
              <h2 id="purchase-volume">Virtual purchases, last {RECENT_DAYS} days</h2>
              <Link className="admin-panel-link" to="/admin/reports">Full report</Link>
            </div>
            {recent && snapshot ? <DailyVolumeChart daily={recent.investments.daily} dates={snapshot.dates} /> : pending('purchase volume')}
          </section>

          <section className="admin-panel" aria-labelledby="campaign-progress">
            <div className="admin-panel-heading">
              <h2 id="campaign-progress">Campaigns closest to target</h2>
              <Link className="admin-panel-link" to="/marketplace">Marketplace</Link>
            </div>
            {campaigns ? <CampaignProgressList campaigns={campaigns.map(publishedProgress)} /> : pending('campaign progress')}
          </section>

          <section className="admin-panel" aria-labelledby="campaign-status">
            <div className="admin-panel-heading">
              <h2 id="campaign-status">Campaigns by status</h2>
              <Link className="admin-panel-link" to="/admin/campaigns">Campaign reviews</Link>
            </div>
            {report ? <RankedBars rows={campaignStatusRows(report)} caption="Number of campaigns in each status" empty="No campaigns have been created yet." /> : pending('campaign status')}
          </section>

          <section className="admin-panel" aria-labelledby="sector-funding">
            <div className="admin-panel-heading"><h2 id="sector-funding">Virtual funding by sector</h2></div>
            {report ? <RankedBars rows={sectorRows(report)} caption="Virtual taka raised in each business sector" empty="No sector has received virtual funding yet." /> : pending('sector funding')}
          </section>
        </div>

        <div className="admin-overview-grid">
          <section className="admin-panel" aria-labelledby="review-queues">
            <div className="admin-panel-heading"><h2 id="review-queues">Review queues</h2></div>
            <ul className="admin-overview-list" role="list">
              {queues.map(({ title, href, count, detail }) => (
                <li key={title}>
                  <Link className="admin-queue-row" to={href}>
                    <div><h3>{title}</h3><p>{detail}</p></div>
                    <span className="admin-queue-count" data-pending={count !== undefined && count > 0}>
                      {count === undefined ? (loading ? 'Loading…' : 'Unavailable') : `${numberFormat.format(count)} pending`}
                    </span>
                    <span className="admin-queue-arrow" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="admin-panel" aria-labelledby="recent-activity">
            <div className="admin-panel-heading">
              <h2 id="recent-activity">Recent activity</h2>
              <Link className="admin-panel-link" to="/admin/audit-events">View audit trail</Link>
            </div>
            {activity?.length ? <ul className="admin-overview-list admin-activity" role="list">
              {activity.map(event => <li key={event._id}>
                <div><h3>{auditLabel(event.action)}</h3><p>{auditLabel(event.actorRole)} · {auditLabel(event.entityType)}</p></div>
                <time dateTime={event.createdAt}>{formatCampaignDate(event.createdAt)}</time>
              </li>)}
            </ul> : <p className="admin-panel-message">{activity ? 'No activity recorded yet.' : loading ? 'Loading recent activity…' : 'Recent activity is unavailable.'}</p>}
          </section>
        </div>
      </main>
    </div>
  );
}
