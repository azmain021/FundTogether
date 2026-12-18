import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { listPublishedCampaigns } from './api/campaigns';
import type { PublishedCampaign } from './api/types';
import { returnRateLabel } from './campaigns/repayment-display';
import { useSession } from './auth/session';
import { fundingPercent } from './campaigns/campaign-display';
import AllocationBar from './funding/AllocationBar';
import FundingBar from './funding/FundingBar';
import { sample, sampleBudget } from './funding/sample';
import PublicFooter from './layout/PublicFooter';
import SiteHeader from './layout/SiteHeader';
import { formatTaka } from './wallet/format-taka';

const maximumUnits = 20;

function DemoTicket() {
  const [units, setUnits] = useState(5);
  const amount = units * sample.unitPrice;

  return (
    <section className="demo-ticket" aria-labelledby="demo-ticket-title">
      <div className="demo-ticket-heading">
        <div>
          <h2 id="demo-ticket-title">Try virtual funding</h2>
          <p>{sample.name} · Sample campaign</p>
        </div>
        <Link className="capital-link demo-details" to={`${sample.href}?amount=${amount}`}>Open sample</Link>
      </div>
      <div className="demo-ticket-body">
        <div className="demo-quote">
          <div className="min-w-0">
            <label htmlFor="demo-units" className="demo-label">Virtual units <strong aria-hidden="true">{units}</strong></label>
            <div className="demo-slider">
              <FundingBar percent={(units - 1) / (maximumUnits - 1) * 100} />
              <input id="demo-units" type="range" min="1" max={maximumUnits} value={units}
                aria-valuetext={`${units} virtual units`}
                onChange={event => setUnits(Number(event.target.value))} />
            </div>
          </div>
          <div className="demo-total">
            <span>Example cost</span>
            <output htmlFor="demo-units" className="demo-amount">{formatTaka(amount)}</output>
            <span className="demo-unit-price">{formatTaka(sample.unitPrice)} per unit</span>
          </div>
        </div>
        <section className="demo-budget" aria-labelledby="demo-budget-title">
          <h3 id="demo-budget-title">Where it goes</h3>
          <AllocationBar amount={amount} maximum={maximumUnits * sample.unitPrice} />
          <dl className="allocation-legend">
            {sample.allocations.map(({ key, name, share }) => (
              <div key={key}>
                <dt><span aria-hidden="true" className={`allocation-dot allocation-${key}`} />{name}</dt>
                <dd>{formatTaka(amount * share / 100)} <span>{share}%</span></dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </section>
  );
}

function PublishedCampaigns() {
  const [requestId, setRequestId] = useState(0);
  const [result, setResult] = useState<{ requestId: number; items?: PublishedCampaign[] }>();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    listPublishedCampaigns({ limit: 3, sort: 'newest' }, controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setResult({ requestId, items: data.items });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ requestId });
      });
    return () => controller.abort();
  }, [requestId]);

  const resolved = result?.requestId === requestId ? result : undefined;

  return (
    <section className="home-market" aria-labelledby="published-campaigns">
      <div className="page-container">
        <div className="home-section-heading">
          <h2 id="published-campaigns" ref={heading} tabIndex={-1}>Published campaigns</h2>
          <Link to="/marketplace" className="capital-button">View marketplace</Link>
        </div>
        {!resolved && <p role="status" className="home-feed-note">Loading campaigns…</p>}
        {resolved && !resolved.items && <div className="home-feed-note">
          <p role="alert">Campaigns are temporarily unavailable.</p>
          <button className="capital-link" type="button" onClick={() => {
            heading.current?.focus({ preventScroll: true });
            setRequestId(id => id + 1);
          }}>Try again</button>
        </div>}
        {resolved?.items?.length === 0 && <div className="home-feed-note">
          <div><strong>No campaigns published yet</strong><p>Approved campaigns will appear here.</p></div>
          <Link className="capital-link" to={sample.href}>Explore the sample</Link>
        </div>}
        {!!resolved?.items?.length && (
          <ul className="home-campaign-list" role="list">
            {resolved.items.map(campaign => {
              const progress = fundingPercent(campaign.totalUnits, campaign.remainingUnits);
              const raised = Math.max(0, campaign.totalUnits - campaign.remainingUnits) * campaign.unitPrice;
              const business = campaign.businessSnapshot;
              const businessName = business?.name.trim();
              const location = business?.district || business?.division;
              const metadata = [
                businessName?.toLowerCase() !== campaign.title.trim().toLowerCase() && businessName,
                location,
              ].filter(Boolean).join(' · ');

              return (
                <li className="home-campaign" key={campaign._id}>
                  <div className="home-campaign-identity">
                    <h3><Link className="home-campaign-name" to={`/campaigns/${campaign._id}`}>{campaign.title}</Link></h3>
                    {metadata && <p>{metadata}</p>}
                    {campaign.repaymentAgreement && <p>{returnRateLabel(campaign.repaymentAgreement.annualReturnRateBps)} agreed annual rate · {campaign.repaymentAgreement.investmentDurationMonths} months</p>}
                  </div>
                  <div className="home-campaign-funding">
                    <dl className="home-funding-amounts">
                      <div><dt>Virtual raised</dt><dd>{formatTaka(raised)}</dd></div>
                      <div><dt>Virtual target</dt><dd>{formatTaka(campaign.fundingTarget)}</dd></div>
                      <div><dt>Per virtual unit</dt><dd>{formatTaka(campaign.unitPrice)}</dd></div>
                    </dl>
                    <div className="home-campaign-progress">
                      <FundingBar percent={progress} />
                      <p>{progress}% funded</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

const steps = [
  { title: 'Set a target', description: 'The business explains what funding would cover and sets a virtual target and unit price.', label: 'Virtual target', value: formatTaka(sample.target) },
  { title: 'Review the campaign', description: 'An administrator checks the submission before it appears in the marketplace.', label: 'Publication', value: 'Approval required' },
  { title: 'Try buying units', description: 'Investors use a virtual balance and can track purchases in their account.', label: 'Per virtual unit', value: formatTaka(sample.unitPrice) },
];

function FundingWorkflow() {
  const { units } = sampleBudget(sample.target);

  return (
    <section className="home-workflow" aria-labelledby="how-it-works">
      <div className="page-container home-workflow-layout">
        <div className="home-section-heading home-workflow-heading">
          <h2 id="how-it-works" tabIndex={-1}>How funding works</h2>
          <div className="workflow-unit-count">
            <p><strong>{units.toLocaleString('en-BD')}</strong> virtual units</p>
            <p>Shobuj Bazar’s example target divided by its unit price.</p>
          </div>
        </div>
        <div className="workflow-example">
          <div className="workflow-example-label"><strong>{sample.name}</strong><span>Sample campaign</span></div>
          <ol className="home-workflow-steps" role="list">
            {steps.map(({ title, description, label, value }, index) => (
              <li key={title}>
                <span aria-hidden="true" className="workflow-position">{index + 1}</span>
                <div className="workflow-step-copy"><h3>{title}</h3><p>{description}</p></div>
                <dl className="workflow-step-value"><div><dt>{label}</dt><dd>{value}</dd></div></dl>
              </li>
            ))}
          </ol>
          <div className="workflow-example-action"><Link to={sample.href} className="capital-button capital-action">Try the sample</Link></div>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const { user } = useSession();
  const isOwner = user?.role === 'business_owner';

  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1}>
        <section className="page-container capital-hero">
          <div className="capital-hero-copy">
            <h1>See capital <span>at work.</span></h1>
            <p>Explore how Bangladeshi businesses get funded. Create a campaign or learn to invest using virtual taka.</p>
            <div className="capital-hero-actions">
              <Link className="capital-button capital-action" to="/marketplace">Explore campaigns</Link>
              <Link className="capital-button capital-action" to={isOwner ? '/business' : '/business/register'}>
                {isOwner ? 'Manage campaigns' : 'Start a campaign'}
              </Link>
            </div>
          </div>
          <div className="capital-hero-stage">
            <div className="shop-portrait">
              <img src="/images/shobuj-bazar-model.webp"
                srcSet="/images/shobuj-bazar-model-small.webp 720w, /images/shobuj-bazar-model.webp 1280w"
                sizes="(min-width: 1300px) 710px, (min-width: 960px) 54vw, 100vw"
                alt="Illustrative miniature of the fictional Shobuj Bazar produce and grocery shop"
                width="1280" height="853" fetchPriority="high" />
            </div>
            <DemoTicket />
          </div>
        </section>
        <FundingWorkflow />
        <PublishedCampaigns />
      </main>
      <PublicFooter />
    </div>
  );
}
