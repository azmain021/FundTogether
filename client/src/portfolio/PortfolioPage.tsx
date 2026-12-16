import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getPortfolio, type PortfolioResponse } from '../api/portfolio';
import AccountLinks from '../auth/AccountLinks';
import { formatTaka } from '../wallet/format-taka';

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
    <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
      <header className="border-b border-[#DCE5EB] bg-white">
        <div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
          <Link to="/" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link>
          <AccountLinks />
        </div>
      </header>
      <main className="page-container py-10">
        <Link to="/investor" className="text-sm font-semibold text-[#047857]">Back to investor account</Link>
        <h1 className="mt-3 text-3xl font-bold">My portfolio</h1>
        <p className="mt-2 text-sm text-[#526B82]">Your holdings are shown at the virtual purchase cost. No market value or returns are calculated.</p>

        {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {!data && !error && <p role="status" className="mt-6 text-sm text-[#526B82]">Loading portfolio…</p>}

        {data && <>
          <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Portfolio summary">
            {[
              ['Total virtual amount invested', formatTaka(data.summary.totalInvested)],
              ['Campaigns', data.summary.campaignCount.toLocaleString('en-BD')],
              ['Units held', data.summary.totalUnits.toLocaleString('en-BD')],
              ['Wallet balance', formatTaka(data.summary.walletBalance)],
            ].map(([label, value]) => (
              <article key={label} className="rounded-2xl border border-[#DCE5EB] bg-white p-5 shadow-sm">
                <p className="text-sm text-[#627D98]">{label}</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
              </article>
            ))}
          </section>

          <section className="mt-7 rounded-2xl border border-[#DCE5EB] bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold">Investment by sector</h2>
            {data.bySector.length === 0 ? <p className="mt-4 text-sm text-[#627D98]">Your sector distribution will appear after your first purchase.</p> : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {data.bySector.map(item => (
                  <div key={item.sector}>
                    <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{sectorName(item.sector)}</span><span className="text-[#526B82]">{formatTaka(item.amount)} · {item.percent}%</span></div>
                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#E7EDF2]"><div className="h-full rounded-full bg-[#059669]" style={{ width: `${item.percent}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="mt-7 rounded-2xl border border-[#DCE5EB] bg-white p-5 shadow-sm">
            <h2 className="text-xl font-bold">Holdings</h2>
            {data.holdings.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-[#627D98]">You haven’t purchased any campaign units yet.</p>
                <Link to="/marketplace" className="mt-4 inline-block rounded-lg bg-[#059669] px-4 py-2 text-sm font-bold text-white">Explore campaigns</Link>
              </div>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="border-b border-[#E8EEF2] text-xs uppercase tracking-wide text-[#627D98]"><tr>
                    <th className="px-3 py-3">Campaign</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Sector</th><th className="px-3 py-3">Units</th><th className="px-3 py-3">Purchase cost</th><th className="px-3 py-3">Avg. unit price</th><th className="px-3 py-3">Funded</th><th className="px-3 py-3">First / last purchase</th>
                  </tr></thead>
                  <tbody className="divide-y divide-[#E8EEF2]">{data.holdings.map(holding => (
                    <tr key={holding.campaignId}>
                      <td className="px-3 py-4 font-semibold"><Link className="text-[#047857] hover:underline" to={`/campaigns/${holding.campaignId}`}>{holding.title}</Link></td>
                      <td className="px-3 py-4 capitalize">{holding.status.replaceAll('_', ' ')}</td>
                      <td className="px-3 py-4">{sectorName(holding.sector)}</td>
                      <td className="px-3 py-4 tabular-nums">{holding.units.toLocaleString('en-BD')}</td>
                      <td className="px-3 py-4 tabular-nums">{formatTaka(holding.totalCost)}</td>
                      <td className="px-3 py-4 tabular-nums">{formatTaka(holding.averageUnitPrice)}</td>
                      <td className="px-3 py-4 tabular-nums">{holding.percentFunded}%</td>
                      <td className="px-3 py-4 text-xs text-[#526B82]">{dateFormat.format(new Date(holding.firstPurchase))}<br />{dateFormat.format(new Date(holding.lastPurchase))}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </>}
      </main>
    </div>
  );
}
