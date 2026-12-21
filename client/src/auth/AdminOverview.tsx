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
import BusinessDeposits from '../wallet/BusinessDeposits';
import FinancialOverview from '../reports/FinancialOverview';
import { formatAge, formatPercent, formatVirtualTaka, numberFormat } from '../reports/report-format';
import { CampaignProgressList, DailyVolumeChart, DashboardPanel, PanelMessage, RankedBars, StatStrip, type Stat } from '../reports/DashboardCharts';
import {
  RECENT_DAYS, campaignStatusRows, changeText, previousWindow, publishedProgress, recentDates, sectorRows, verificationLabel, type RankedRow,
} from '../reports/dashboard-data';

type Snapshot = {
  request: number;
  dates: string[];
  reports: PromiseSettledResult<ReportsOverview>;
  profileChanges: PromiseSettledResult<PendingProfileChange[]>;
  activity: PromiseSettledResult<AuditPage>;
  recent: PromiseSettledResult<ReportsOverview>;
  previous: PromiseSettledResult<ReportsOverview>;
  campaigns: PromiseSettledResult<MarketplaceCampaignResponse>;
};

const countStatus = (rows: ReportStatus[] | undefined, status: string) =>
  rows && (rows.find(row => row.status === status)?.count ?? 0);
const value = <T,>(result?: PromiseSettledResult<T>) => result?.status === 'fulfilled' ? result.value : undefined;

export default function AdminOverview() {
  const [request, setRequest] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const dates = recentDates();
    const before = previousWindow(dates);
    void Promise.allSettled([
      getReportsOverview('', signal),
      getPendingProfileChanges(signal),
      getAuditEvents(new URLSearchParams({ page: '1' }), signal),
      getReportsOverview(new URLSearchParams({ from: dates[0] }).toString(), signal),
      getReportsOverview(new URLSearchParams(before).toString(), signal),
      listPublishedCampaigns({ sort: 'most_funded', limit: 5 }, signal),
    ]).then(([reports, profileChanges, activity, recent, previous, campaigns]) => {
      if (!signal.aborted) setSnapshot({ request, dates, reports, profileChanges, activity, recent, previous, campaigns });
    });
    return () => controller.abort();
  }, [request]);

  const loading = snapshot?.request !== request;
  const report = value(snapshot?.reports);
  const profiles = value(snapshot?.profileChanges);
  // Sign-ins stay in the audit trail; the overview shows changes to records.
  const activity = value(snapshot?.activity)?.items.filter(event => event.action !== 'ADMIN_LOGIN').slice(0, 6);
  const recent = value(snapshot?.recent);
  const previous = value(snapshot?.previous);
  const campaigns = value(snapshot?.campaigns)?.items;
  const unavailable = !loading && [report, profiles, activity, recent, previous, campaigns].some(item => item === undefined);
  const missing = (label: string) => <PanelMessage>{loading ? `Loading ${label}…` : `${label.charAt(0).toUpperCase()}${label.slice(1)} is unavailable.`}</PanelMessage>;

  const totalCampaigns = report?.campaigns.reduce((total, row) => total + row.count, 0);
  const averagePurchase = report && report.investments.count ? BigInt(report.investments.amount) / BigInt(report.investments.count) : undefined;
  const reviewed = report ? report.campaignReviews.approved + report.campaignReviews.rejected : 0;
  const stats: Stat[] = [
    { label: 'Verified businesses', value: report ? numberFormat.format(countStatus(report.businesses, 'approved') ?? 0) : '—',
      detail: report && `${numberFormat.format(report.backlog.pendingCount)} application${report.backlog.pendingCount === 1 ? '' : 's'} waiting` },
    { label: 'Live campaigns', value: report ? numberFormat.format(countStatus(report.campaigns, 'active') ?? 0) : '—',
      detail: totalCampaigns !== undefined && `${numberFormat.format(totalCampaigns)} campaigns in total` },
    { label: 'Active investors', value: report ? numberFormat.format(report.activeInvestors) : '—', detail: 'Made at least one purchase' },
    { label: 'Confirmed purchases', value: report ? numberFormat.format(report.investments.count) : '—',
      detail: averagePurchase !== undefined && `Average ${formatVirtualTaka(averagePurchase.toString())}` },
    { label: 'Virtual purchase volume', value: report ? formatVirtualTaka(report.investments.amount) : '—', detail: 'All time' },
    { label: `Volume, last ${RECENT_DAYS} days`, value: recent ? formatVirtualTaka(recent.investments.amount) : '—',
      detail: recent && previous && changeText(Number(recent.investments.amount), Number(previous.investments.amount)) },
    { label: 'Campaign approval rate', value: report ? formatPercent(report.campaignReviews.approvalRate) : '—',
      detail: report && `${numberFormat.format(report.campaignReviews.approved)} of ${numberFormat.format(reviewed)} reviews approved` },
    { label: 'Application turnaround', value: report ? formatAge(report.backlog.averageTurnaroundMs) : '—',
      detail: report?.backlog.oldestPendingAgeMs != null ? `Oldest waiting ${formatAge(report.backlog.oldestPendingAgeMs)}` : 'Average time to a decision' },
  ];

  const queues = [
    { title: 'Business applications', href: '/admin/applications', count: report?.backlog.pendingCount,
      detail: report?.backlog.oldestPendingAgeMs != null ? `Oldest waiting ${formatAge(report.backlog.oldestPendingAgeMs)}` : 'Submitted or under review' },
    { title: 'Profile changes', href: '/admin/profile-changes', count: profiles?.length, detail: profiles?.[0]?.businessName ?? 'Changes to verified profiles' },
    { title: 'Campaign reviews', href: '/admin/campaigns?status=pending_review',
      count: countStatus(report?.campaigns, 'pending_review'), detail: 'Submissions awaiting a decision' },
  ];

  const verificationRows: RankedRow[] = report?.businesses.map(row => ({
    key: row.status, label: verificationLabel(row.status), value: row.count, display: numberFormat.format(row.count),
  })) ?? [];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container admin-overview">
        <header className="admin-overview-heading">
          <div>
            <h1 className="dashboard-title">Admin overview</h1>
            {report && <p className="dashboard-subtitle">Platform figures updated <time dateTime={report.generatedAt}>{formatCampaignDate(report.generatedAt)}</time> (Dhaka)</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/reports" className="capital-button">Reports</Link>
            <button type="button" className="capital-button" aria-disabled={loading} onClick={() => { if (!loading) setRequest(count => count + 1); }}>
              {loading && snapshot ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </header>

        {loading && <p role="status" className="sr-only">{snapshot ? 'Refreshing dashboard…' : 'Loading dashboard…'}</p>}
        {unavailable && <p role="alert" className="admin-overview-alert">Some dashboard data is unavailable. Refresh to try again.</p>}

        <StatStrip label="Platform figures" stats={stats} />
        <BusinessDeposits admin />
        <BusinessDeposits admin withdrawal />
        <FinancialOverview role="admin" />

        <div className="dashboard-grid">
          <DashboardPanel id="purchase-volume" title={`Virtual purchases, last ${RECENT_DAYS} days`} span={2} link={{ to: '/admin/reports', label: 'Full report' }}>
            {recent && snapshot ? <DailyVolumeChart daily={recent.investments.daily} dates={snapshot.dates}
              previous={previous && { amount: Number(previous.investments.amount), count: previous.investments.count }} /> : missing('purchase volume')}
          </DashboardPanel>

          <DashboardPanel id="review-queues" title="Review queues">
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
          </DashboardPanel>

          <DashboardPanel id="campaign-progress" title="Closest to target" link={{ to: '/marketplace', label: 'Marketplace' }}>
            {campaigns ? <CampaignProgressList campaigns={campaigns.map(publishedProgress)} /> : missing('campaign progress')}
          </DashboardPanel>

          <DashboardPanel id="campaign-status" title="Campaigns by status" link={{ to: '/admin/campaigns?status=all', label: 'All campaigns' }}>
            {report ? <RankedBars rows={campaignStatusRows(report)} caption="Number of campaigns in each status" empty="No campaigns have been created yet." /> : missing('campaign status')}
          </DashboardPanel>

          <DashboardPanel id="sector-funding" title="Funding by sector">
            {report ? <RankedBars rows={sectorRows(report)} caption="Virtual taka raised in each business sector" empty="No sector has received virtual funding yet." /> : missing('sector funding')}
          </DashboardPanel>

          <DashboardPanel id="business-verification" title="Business verification" link={{ to: '/admin/applications?status=all', label: 'Applications' }}>
            {report ? <RankedBars rows={verificationRows} caption="Number of businesses in each verification status" empty="No businesses have registered yet." /> : missing('verification status')}
          </DashboardPanel>

          <DashboardPanel id="recent-activity" title="Recent activity" span={2} link={{ to: '/admin/audit-events', label: 'Audit trail' }}>
            {activity?.length ? <ul className="admin-overview-list admin-activity" role="list">
              {activity.map(event => <li key={event._id}>
                <div><h3>{auditLabel(event.action)}</h3><p>{auditLabel(event.actorRole)} · {auditLabel(event.entityType)}</p></div>
                <time dateTime={event.createdAt}>{formatCampaignDate(event.createdAt)}</time>
              </li>)}
            </ul> : activity ? <PanelMessage>No activity recorded yet.</PanelMessage> : missing('recent activity')}
          </DashboardPanel>
        </div>
      </main>
    </div>
  );
}
