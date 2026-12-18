import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getPortfolio, type PortfolioResponse } from '../api/portfolio';
import SiteHeader from '../layout/SiteHeader';
import FundingBar from '../funding/FundingBar';
import { formatTaka } from '../wallet/format-taka';
import FinancialOverview from '../reports/FinancialOverview';

const dateFormat = new Intl.DateTimeFormat('en-BD', { year: 'numeric', month: 'short', day: 'numeric' });
const sectorName = (sector: string) => sector.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());

export default function PortfolioPage() {
  const [data, setData] = useState<PortfolioResponse>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getPortfolio(controller.signal).then(setData).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load your portfolio.');
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container workspace-page">
        <h1 className="dashboard-title">My portfolio</h1>
        <p className="dashboard-subtitle">Your virtual holdings, expected repayments and actual funds received.</p>

        {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {!data && !error && <p role="status" className="mt-6 text-sm text-muted">Loading portfolio…</p>}

        {data && <>
          <dl className="dashboard-stats mt-4" aria-label="Portfolio summary">
            {[
              ['Active invested principal', formatTaka(data.summary.totalInvested)],
              ['Campaigns', data.summary.campaignCount.toLocaleString('en-BD')],
              ['Units held', data.summary.totalUnits.toLocaleString('en-BD')],
              ['Wallet balance', formatTaka(data.summary.walletBalance)],
              ...(data.summary.totalRefunded ? [['Virtual funds refunded', formatTaka(data.summary.totalRefunded)]] : []),
            ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="dashboard-stat-value">{value}</dd></div>)}
          </dl>
          <FinancialOverview role="investor" />

          <section className="mt-4 workspace-card">
            <h2 className="text-lg font-bold">Investment by sector</h2>
            {data.bySector.length === 0 ? <p className="mt-4 text-sm text-muted">Your sector distribution will appear after your first purchase.</p> : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {data.bySector.map(item => (
                  <div key={item.sector}>
                    <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{sectorName(item.sector)}</span><span className="text-muted">{formatTaka(item.amount)} · {item.percent}%</span></div>
                    <div className="mt-2"><FundingBar percent={item.percent} /></div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="mt-4 workspace-card">
            <h2 className="text-lg font-bold">Holdings</h2>
            {data.holdings.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-muted">You have no active campaign holdings.</p>
                <Link to="/marketplace" className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white">Explore campaigns</Link>
              </div>
            ) : (
              <div role="region" aria-label="Holdings table" tabIndex={0} className="scroll-region mt-4 overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="border-b border-divider text-xs font-semibold text-muted"><tr>
                    <th className="px-3 py-3">Campaign</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Sector</th><th className="px-3 py-3">Units</th><th className="px-3 py-3">Purchase cost</th><th className="px-3 py-3">Avg. unit price</th><th className="px-3 py-3">Funded</th><th className="px-3 py-3">First / last purchase</th>
                  </tr></thead>
                  <tbody className="divide-y divide-divider">{data.holdings.map(holding => (
                    <tr key={holding.campaignId}>
                      <td className="px-3 py-4 font-semibold"><Link className="text-primary hover:underline" to={`/campaigns/${holding.campaignId}`}>{holding.title}</Link>{holding.repaymentAgreement && <p className="mt-1 text-xs font-normal text-muted">{holding.repaymentAgreement.annualReturnRateBps / 100}% annual simple return · {holding.repaymentAgreement.investmentDurationMonths} months</p>}</td>
                      <td className="px-3 py-4"><span className="capitalize">{holding.status.replaceAll('_', ' ')}</span>{holding.settlementStatus === 'escrow' && <p className="mt-1 text-xs text-muted">Held in escrow</p>}{holding.settlementStatus === 'refund_pending' && <p className="mt-1 text-xs text-muted">Refund pending</p>}</td>
                      <td className="px-3 py-4">{sectorName(holding.sector)}</td>
                      <td className="px-3 py-4 tabular-nums">{holding.units.toLocaleString('en-BD')}</td>
                      <td className="px-3 py-4 tabular-nums">{formatTaka(holding.totalCost)}</td>
                      <td className="px-3 py-4 tabular-nums">{formatTaka(holding.averageUnitPrice)}</td>
                      <td className="px-3 py-4 tabular-nums">{holding.percentFunded}%</td>
                      <td className="px-3 py-4 text-xs text-muted">{dateFormat.format(new Date(holding.firstPurchase))}<br />{dateFormat.format(new Date(holding.lastPurchase))}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
          {!!data.refundedCampaigns?.length && <section className="mt-4 workspace-card">
            <div className="flex items-baseline justify-between gap-3"><h2 className="text-lg font-bold">Refunded investments</h2><Link to="/investor/history" className="text-sm font-semibold text-primary hover:underline">History</Link></div>
            <ul className="mt-3 divide-y divide-divider">{data.refundedCampaigns.map(campaign => <li key={campaign.campaignId} className="flex justify-between gap-3 py-3 text-sm"><Link to={`/campaigns/${campaign.campaignId}`} className="font-semibold text-primary">{campaign.title}</Link><span className="tabular-nums">{formatTaka(campaign.totalRefunded)} refunded</span></li>)}</ul>
          </section>}
          {!!data.repaidCampaigns?.length && <section className="mt-4 workspace-card"><h2 className="text-lg font-bold">Fully repaid investments</h2><ul className="mt-3 divide-y divide-divider">{data.repaidCampaigns.map(campaign => <li key={campaign.campaignId} className="py-3"><Link className="font-semibold text-primary" to="/investor/history">{campaign.title}</Link></li>)}</ul></section>}
        </>}
      </main>
    </div>
  );
}
