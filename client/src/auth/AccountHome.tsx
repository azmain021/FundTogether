import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { listInvestments, type InvestmentHistoryItem } from '../api/investments';
import { getPortfolio, type PortfolioResponse } from '../api/portfolio';
import type { InvestmentDay } from '../api/reports';
import type { WatchlistItem } from '../api/types';
import { getWallet, type WalletSummary } from '../api/wallet';
import { listWatchlist } from '../api/watchlists';
import FundingBar from '../funding/FundingBar';
import SiteHeader from '../layout/SiteHeader';
import { CampaignProgressList, DailyVolumeChart, DashboardPanel, PanelMessage, RankedBars, StatStrip, type Stat } from '../reports/DashboardCharts';
import { RECENT_DAYS, changeText, previousWindow, recentDates, type ProgressCampaign, type RankedRow } from '../reports/dashboard-data';
import { numberFormat, reportLabel } from '../reports/report-format';
import { formatTaka } from '../wallet/format-taka';
import { useSession } from './session';

const MAX_HISTORY_PAGES = 20;
const shortDate = new Intl.DateTimeFormat('en-BD', { month: 'short', day: 'numeric', timeZone: 'Asia/Dhaka' });

type Snapshot = {
  request: number;
  dates: string[];
  wallet?: WalletSummary;
  portfolio?: PortfolioResponse;
  recent?: InvestmentHistoryItem[];
  previous?: InvestmentHistoryItem[];
  watchlist?: WatchlistItem[];
  partial: boolean;
};

function settled<T>(result: PromiseSettledResult<T>) {
  return result.status === 'fulfilled' ? result.value : undefined;
}

/** Every confirmed purchase since `from`: the first page sizes the rest, which load in parallel (capped). */
async function purchasesSince(from: string, signal: AbortSignal) {
  const first = await listInvestments({ from, page: 1 }, signal);
  const pages = Math.min(MAX_HISTORY_PAGES, Math.ceil(first.total / Math.max(first.pageSize, 1)));
  const rest = await Promise.all(Array.from({ length: Math.max(pages - 1, 0) }, (_, index) => listInvestments({ from, page: index + 2 }, signal)));
  return [first, ...rest].flatMap(result => result.items);
}

// # Page
export default function AccountHome() {
  const { user } = useSession();
  const [request, setRequest] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const dates = recentDates();
    const before = previousWindow(dates);
    void Promise.allSettled([getWallet(signal), getPortfolio(signal), purchasesSince(before.from, signal), listWatchlist(signal)])
      .then(([wallet, portfolio, history, watchlist]) => {
        if (signal.aborted) return;
        const purchases = settled(history);
        setSnapshot({
          request, dates,
          wallet: settled(wallet), portfolio: settled(portfolio), watchlist: settled(watchlist),
          recent: purchases?.filter(item => item.createdAt.slice(0, 10) >= dates[0]),
          previous: purchases?.filter(item => item.createdAt.slice(0, 10) < dates[0]),
          partial: [wallet, portfolio, history, watchlist].some(item => item.status === 'rejected'),
        });
      });
    return () => controller.abort();
  }, [request]);

  const loading = snapshot?.request !== request;
  const current = loading ? undefined : snapshot;
  const balance = snapshot?.wallet?.balance ?? snapshot?.portfolio?.summary.walletBalance;
  const summary = snapshot?.portfolio?.summary;
  const budget = balance !== undefined && summary ? balance + summary.totalInvested : undefined;
  const usedPercent = budget ? (summary!.totalInvested / budget) * 100 : 0;

  const recentSpend = snapshot?.recent?.reduce((sum, item) => sum + item.totalCost, 0);
  const previousSpend = snapshot?.previous?.reduce((sum, item) => sum + item.totalCost, 0);
  const holdings = snapshot?.portfolio?.holdings;
  const largest = holdings?.reduce<(typeof holdings)[number] | undefined>((top, holding) => !top || holding.totalCost > top.totalCost ? holding : top, undefined);
  const fundedCount = holdings?.filter(holding => holding.status === 'funded').length;

  const stats: Stat[] = [
    { label: 'Virtual wallet balance', value: balance === undefined ? '—' : formatTaka(balance), detail: 'Available to invest' },
    { label: 'Total invested', value: summary ? formatTaka(summary.totalInvested) : '—',
      detail: budget ? <><span className="owner-budget-bar"><FundingBar percent={usedPercent} /></span>{Math.round(usedPercent)}% of your virtual budget</> : undefined },
    { label: `Spent, last ${RECENT_DAYS} days`, value: recentSpend === undefined ? '—' : formatTaka(recentSpend),
      detail: recentSpend !== undefined && previousSpend !== undefined && changeText(recentSpend, previousSpend) },
    { label: `Purchases, last ${RECENT_DAYS} days`, value: snapshot?.recent ? numberFormat.format(snapshot.recent.length) : '—',
      detail: snapshot?.recent && snapshot.previous && changeText(snapshot.recent.length, snapshot.previous.length) },
    { label: 'Campaigns backed', value: summary ? numberFormat.format(summary.campaignCount) : '—',
      detail: summary && `${numberFormat.format(summary.totalUnits)} units held` },
    { label: 'Average unit price', value: summary?.totalUnits ? formatTaka(Math.round(summary.totalInvested / summary.totalUnits)) : '—', detail: 'Across all holdings' },
    { label: 'Largest holding', value: largest ? formatTaka(largest.totalCost) : '—', detail: largest?.title },
    { label: 'Fully funded holdings', value: fundedCount === undefined ? '—' : numberFormat.format(fundedCount),
      detail: holdings && `of ${numberFormat.format(holdings.length)} campaigns backed` },
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container admin-overview">
        <header className="admin-overview-heading">
          <div className="min-w-0">
            <h1 className="dashboard-title">Investor overview</h1>
            <p className="dashboard-subtitle wrap-anywhere">Signed in as {user?.displayName}{user?.email && ` (${user.email})`}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/marketplace" className="capital-button capital-action">Browse campaigns</Link>
            <button type="button" className="capital-button" aria-disabled={loading} onClick={() => { if (!loading) setRequest(value => value + 1); }}>
              {loading && snapshot ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </header>

        {loading && <p role="status" className={snapshot ? 'sr-only' : 'text-muted'}>{snapshot ? 'Refreshing your overview…' : 'Loading your overview…'}</p>}
        {current?.partial && <p role="alert" className="admin-overview-alert">Some figures could not be loaded. Refresh to try again.</p>}

        <StatStrip label="Your figures" stats={stats} />

        {snapshot && <InvestorPanels snapshot={snapshot} />}
      </main>
    </div>
  );
}

// # Panels
function InvestorPanels({ snapshot }: { snapshot: Snapshot }) {
  const { portfolio, recent, watchlist, dates } = snapshot;

  const daily: InvestmentDay[] | undefined = recent && Object.values(recent.reduce<Record<string, InvestmentDay>>((days, item) => {
    const date = item.createdAt.slice(0, 10);
    const day = days[date] ??= { date, amount: '0', count: 0 };
    day.amount = String(Number(day.amount) + item.totalCost);
    day.count += 1;
    return days;
  }, {}));

  const holdings: ProgressCampaign[] | undefined = portfolio?.holdings
    .slice().sort((a, b) => b.totalCost - a.totalCost)
    .map(holding => ({
      id: holding.campaignId, title: holding.title, percent: holding.percentFunded,
      summary: `Your stake ${formatTaka(holding.totalCost)} · ${numberFormat.format(holding.units)} unit${holding.units === 1 ? '' : 's'} · ${reportLabel(holding.status)}`,
    }));

  const watched: ProgressCampaign[] | undefined = watchlist?.slice(0, 5).map(({ campaign }) => {
    const sold = campaign.totalUnits - campaign.remainingUnits;
    return {
      id: campaign._id, title: campaign.title, percent: campaign.totalUnits ? sold / campaign.totalUnits * 100 : 0,
      summary: [reportLabel(campaign.status), `${formatTaka(campaign.unitPrice)} per unit`,
        campaign.endsAt && `closes ${shortDate.format(new Date(campaign.endsAt))}`].filter(Boolean).join(' · '),
    };
  });

  const statusRows: RankedRow[] = portfolio ? Object.values(portfolio.holdings.reduce<Record<string, RankedRow>>((rows, holding) => {
    const row = rows[holding.status] ??= { key: holding.status, label: reportLabel(holding.status), value: 0, display: '' };
    row.value += holding.totalCost;
    row.display = formatTaka(row.value);
    return rows;
  }, {})) : [];

  return <div className="dashboard-grid">
    <DashboardPanel id="investor-activity" title={`Your purchases, last ${RECENT_DAYS} days`} span={2} link={{ to: '/investor/history', label: 'History' }}>
      {daily ? <DailyVolumeChart daily={daily} dates={dates} unit="purchase"
        previous={snapshot.previous && { amount: snapshot.previous.reduce((sum, item) => sum + item.totalCost, 0), count: snapshot.previous.length }} /> : <Unavailable label="Purchase activity" />}
    </DashboardPanel>

    <DashboardPanel id="investor-sectors" title="Allocation by sector">
      {portfolio ? <RankedBars caption="Your virtual taka invested in each sector" empty="Your sector mix will appear after your first purchase."
        rows={portfolio.bySector.map(row => ({ key: row.sector, label: reportLabel(row.sector), value: row.amount, display: `${formatTaka(row.amount)} · ${Math.round(row.percent)}%` }))} /> : <Unavailable label="Sector allocation" />}
    </DashboardPanel>

    <DashboardPanel id="investor-holdings" title="Your holdings" link={{ to: '/investor/portfolio', label: 'Portfolio' }}>
      {holdings ? <CampaignProgressList campaigns={holdings.slice(0, 5)} empty="You have not backed a campaign yet. Browse the marketplace to make your first virtual purchase." /> : <Unavailable label="Holdings" />}
    </DashboardPanel>

    <DashboardPanel id="investor-status" title="Invested by campaign status">
      {portfolio ? <RankedBars rows={statusRows} caption="Your virtual taka by the status of each campaign you backed" empty="Your holdings will appear after your first purchase." /> : <Unavailable label="Holdings by status" />}
    </DashboardPanel>

    <DashboardPanel id="investor-watchlist" title="Watchlist" link={{ to: '/investor/watchlist', label: 'All saved' }}>
      {watched ? <CampaignProgressList campaigns={watched} empty="Save campaigns from the marketplace to follow their progress here." /> : <Unavailable label="Watchlist" />}
    </DashboardPanel>

    <DashboardPanel id="investor-recent" title="Recent purchases" span="full" link={{ to: '/investor/history', label: 'Investment history' }}>
      {recent ? <RecentPurchases items={recent.slice(0, 5)} /> : <Unavailable label="Recent purchases" />}
    </DashboardPanel>
  </div>;
}

function Unavailable({ label }: { label: string }) {
  return <PanelMessage>{label} is unavailable right now.</PanelMessage>;
}

function RecentPurchases({ items }: { items: InvestmentHistoryItem[] }) {
  if (!items.length) return <p className="admin-chart-empty">No purchases in the last {RECENT_DAYS} days.</p>;
  return <ul className="admin-overview-list" role="list">
    {items.map(item => <li key={item._id}>
      <Link className="admin-queue-row" to={`/investor/receipts/${item._id}`}>
        <div>
          <h3 className="wrap-anywhere">{item.campaign?.title ?? 'Campaign no longer listed'}</h3>
          <p>{shortDate.format(new Date(item.createdAt))} · {numberFormat.format(item.units)} unit{item.units === 1 ? '' : 's'} at {formatTaka(item.unitPriceAtPurchase)} · <span className="whitespace-nowrap">Receipt {item.receiptNumber}</span></p>
        </div>
        <span className="admin-queue-count font-bold text-ink">{formatTaka(item.totalCost)}</span>
        <span className="admin-queue-arrow" aria-hidden="true" />
      </Link>
    </li>)}
  </ul>;
}
