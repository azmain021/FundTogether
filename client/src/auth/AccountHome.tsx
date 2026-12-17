import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { listInvestments, type InvestmentHistoryItem } from '../api/investments';
import { getPortfolio, type PortfolioResponse } from '../api/portfolio';
import type { InvestmentDay } from '../api/reports';
import type { WatchlistItem } from '../api/types';
import { getWallet, type WalletSummary } from '../api/wallet';
import { listWatchlist } from '../api/watchlists';
import FundingBar from '../funding/FundingBar';
import SiteHeader from '../layout/SiteHeader';
import { CampaignProgressList, DailyVolumeChart, RankedBars } from '../reports/DashboardCharts';
import { RECENT_DAYS, recentDates, type ProgressCampaign } from '../reports/dashboard-data';
import { numberFormat, reportLabel } from '../reports/report-format';
import { formatTaka } from '../wallet/format-taka';
import { useSession } from './session';

const MAX_HISTORY_PAGES = 10;
const shortDate = new Intl.DateTimeFormat('en-BD', { month: 'short', day: 'numeric', timeZone: 'Asia/Dhaka' });

type Snapshot = {
  request: number;
  dates: string[];
  wallet?: WalletSummary;
  portfolio?: PortfolioResponse;
  recent?: InvestmentHistoryItem[];
  watchlist?: WatchlistItem[];
  partial: boolean;
};

function settled<T>(result: PromiseSettledResult<T>) {
  return result.status === 'fulfilled' ? result.value : undefined;
}

/** Every confirmed purchase since `from`, across history pages (capped). */
async function purchasesSince(from: string, signal: AbortSignal) {
  const items: InvestmentHistoryItem[] = [];
  for (let page = 1; page <= MAX_HISTORY_PAGES; page++) {
    const result = await listInvestments({ from, page }, signal);
    items.push(...result.items);
    if (!result.hasNext) break;
  }
  return items;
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
    void Promise.allSettled([getWallet(signal), getPortfolio(signal), purchasesSince(dates[0], signal), listWatchlist(signal)])
      .then(([wallet, portfolio, recent, watchlist]) => {
        if (signal.aborted) return;
        setSnapshot({
          request, dates,
          wallet: settled(wallet), portfolio: settled(portfolio), recent: settled(recent), watchlist: settled(watchlist),
          partial: [wallet, portfolio, recent, watchlist].some(item => item.status === 'rejected'),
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

  const stats: { label: string; value: string; detail?: ReactNode }[] = [
    { label: 'Virtual wallet balance', value: balance === undefined ? '—' : formatTaka(balance), detail: 'Available to invest' },
    { label: 'Total invested', value: summary ? formatTaka(summary.totalInvested) : '—',
      detail: budget ? <><span className="owner-budget-bar"><FundingBar percent={usedPercent} /></span>{Math.round(usedPercent)}% of your virtual budget</> : undefined },
    { label: 'Campaigns backed', value: summary ? numberFormat.format(summary.campaignCount) : '—',
      detail: summary ? `${numberFormat.format(summary.totalUnits)} units held` : undefined },
    { label: `Purchases, last ${RECENT_DAYS} days`, value: snapshot?.recent ? numberFormat.format(snapshot.recent.length) : '—',
      detail: snapshot?.recent ? formatTaka(snapshot.recent.reduce((sum, item) => sum + item.totalCost, 0)) : undefined },
  ];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container admin-overview">
        <header className="admin-overview-heading">
          <div className="min-w-0">
            <h1 className="capital-heading">Investor overview</h1>
            <p className="mt-2 text-sm text-muted wrap-anywhere">Signed in as {user?.displayName}{user?.email && ` (${user.email})`}</p>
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

        <section aria-labelledby="investor-snapshot">
          <div className="admin-panel-heading">
            <h2 id="investor-snapshot">Snapshot</h2>
            <Link className="admin-panel-link" to="/investor/wallet">Wallet ledger</Link>
          </div>
          <dl className="admin-metrics owner-metrics">
            {stats.map(({ label, value, detail }) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{detail && <dd className="owner-metric-detail">{detail}</dd>}</div>)}
          </dl>
        </section>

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

  return <div className="admin-overview-grid admin-funding-grid">
    <Panel id="investor-activity" title={`Your purchases, last ${RECENT_DAYS} days`} link={{ to: '/investor/history', label: 'History' }}>
      {daily ? <DailyVolumeChart daily={daily} dates={dates} unit="purchase" /> : <Unavailable label="Purchase activity" />}
    </Panel>

    <Panel id="investor-holdings" title="Your holdings" link={{ to: '/investor/portfolio', label: 'Portfolio' }}>
      {holdings ? <CampaignProgressList campaigns={holdings} empty="You have not backed a campaign yet. Browse the marketplace to make your first virtual purchase." /> : <Unavailable label="Holdings" />}
    </Panel>

    <Panel id="investor-sectors" title="Allocation by sector">
      {portfolio ? <RankedBars caption="Your virtual taka invested in each sector" empty="Your sector mix will appear after your first purchase."
        rows={portfolio.bySector.map(row => ({ key: row.sector, label: reportLabel(row.sector), value: row.amount, display: `${formatTaka(row.amount)} · ${Math.round(row.percent)}%` }))} /> : <Unavailable label="Sector allocation" />}
    </Panel>

    <Panel id="investor-watchlist" title="Watchlist" link={{ to: '/investor/watchlist', label: 'All saved' }}>
      {watched ? <CampaignProgressList campaigns={watched} empty="Save campaigns from the marketplace to follow their progress here." /> : <Unavailable label="Watchlist" />}
    </Panel>

    <Panel id="investor-recent" title="Recent purchases" link={{ to: '/investor/history', label: 'Investment history' }} wide>
      {recent ? <RecentPurchases items={recent.slice(0, 5)} /> : <Unavailable label="Recent purchases" />}
    </Panel>
  </div>;
}

function Panel({ id, title, link, wide, children }: { id: string; title: string; link?: { to: string; label: string }; wide?: boolean; children: ReactNode }) {
  return <section className="admin-panel" data-wide={wide} aria-labelledby={id}>
    <div className="admin-panel-heading">
      <h2 id={id}>{title}</h2>
      {link && <Link className="admin-panel-link" to={link.to}>{link.label}</Link>}
    </div>
    {children}
  </section>;
}

function Unavailable({ label }: { label: string }) {
  return <p className="admin-chart-empty">{label} is unavailable right now.</p>;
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
