import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import AllocationBar from './funding/AllocationBar';
import FundingBar from './funding/FundingBar';
import { sample, sampleBudget } from './funding/sample';
import PublicFooter from './layout/PublicFooter';
import SiteHeader from './layout/SiteHeader';
import { formatTaka } from './wallet/format-taka';

const progress = sample.raised / sample.target * 100;
const progressLabel = new Intl.NumberFormat('en-BD', { maximumFractionDigits: 1 }).format(progress);

export default function CampaignDetails() {
  const [search] = useSearchParams();
  const [value, setValue] = useState(() => {
    const amount = Number(search.get('amount'));
    return Number.isSafeInteger(amount) && amount >= sample.unitPrice && amount <= sample.target ? String(amount) : '5000';
  });
  const [confirmed, setConfirmed] = useState(false);
  const amount = Math.max(0, Math.floor(Number(value) || 0));
  const { units, allocated } = sampleBudget(amount);

  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" className="page-container py-7 md:py-11" tabIndex={-1}>
        <Link to="/marketplace" className="capital-link inline-flex min-h-11 items-center">Back to marketplace</Link>
        <div className="sample-layout capital-arrive">
          <div className="min-w-0">
            <h1 className="capital-heading capital-public-title">{sample.name}</h1>
            <p className="mt-2 text-muted">Sample grocery campaign · Dhaka, Bangladesh</p>
            <p className="mt-3 max-w-[58ch]">Try funding a grocery store’s second location. Change the amount to see what it could cover in the sample budget.</p>
          </div>
          <div className="sample-funding">
            <div className="home-progress-label"><strong>{progressLabel}% funded</strong><span>{formatTaka(sample.raised)} virtual raised</span></div>
            <FundingBar percent={progress} showScale />
            <dl className="market-figures">
              <div><dt>Virtual target</dt><dd>{formatTaka(sample.target)}</dd></div>
              <div><dt>Per virtual unit</dt><dd>{formatTaka(sample.unitPrice)}</dd></div>
            </dl>
          </div>
          <form className="sample-calculator" onSubmit={event => { event.preventDefault(); setConfirmed(true); }}>
            <h2 className="text-2xl font-bold">Try the budget calculator</h2>
            <label className="mt-4 block text-sm font-semibold">Virtual amount
              <input type="number" min={sample.unitPrice} step={1} required value={value} className="capital-field mt-1"
                onChange={event => { setValue(event.target.value); setConfirmed(false); }} />
            </label>
            <dl className="sample-quote mt-3">
              <div><dt>Whole units</dt><dd>{units.toLocaleString('en-BD')}</dd></div>
              <div><dt>Virtual amount used</dt><dd>{formatTaka(allocated)}</dd></div>
              <div><dt>Virtual amount left</dt><dd>{formatTaka(amount - allocated)}</dd></div>
            </dl>
            <button type="submit" className="capital-button capital-action mt-4">Calculate allocation</button>
            <p role="status" className="mt-2 text-sm font-semibold text-primary">
              {confirmed && `${units.toLocaleString('en-BD')} virtual units in this example. Your balance is unaffected.`}
            </p>
          </form>
          <section className="sample-budget" aria-labelledby="sample-budget-title">
            <h2 id="sample-budget-title" className="text-2xl font-bold">Where the funding goes</h2>
            <div className="mt-3"><AllocationBar amount={allocated} /></div>
            <table className="mt-3 w-full table-fixed text-sm tabular-nums">
              <thead className="border-b border-divider text-left text-muted">
                <tr><th scope="col" className="w-5/12 py-2">Budget item</th><th scope="col" className="w-2/12 py-2 text-right">Share</th><th scope="col" className="w-5/12 py-2 text-right">Your example</th></tr>
              </thead>
              <tbody className="divide-y divide-divider">
                {sample.allocations.map(({ key, name, share }) => <tr key={key}>
                  <th scope="row" className="py-3 pr-2 text-left font-semibold"><span aria-hidden="true" className={`allocation-dot allocation-${key}`} />{name}</th>
                  <td className="py-3 text-right">{share}%</td>
                  <td className="py-3 pl-2 text-right wrap-anywhere">{formatTaka(allocated * share / 100)}</td>
                </tr>)}
              </tbody>
            </table>
          </section>
          <figure className="sample-portrait">
            <img src="/images/shobuj-bazar-model-small.webp" alt="Illustrative miniature of the fictional Shobuj Bazar shop" width="720" height="480" />
          </figure>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
