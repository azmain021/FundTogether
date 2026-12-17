import type { ReactNode } from 'react';
import { Link } from 'react-router';
import SiteHeader from '../layout/SiteHeader';
import PublicFooter from '../layout/PublicFooter';

const steps = ['Account', 'Business profile', 'Documents and review', 'Campaign'];

export default function OnboardingLayout({ title, description, step, campaignReady = false, children }: {
  title: string;
  description: string;
  step?: number;
  campaignReady?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container py-7 sm:py-11">
        <h1 className="capital-heading">{title}</h1>
        <p className="mt-2 max-w-[62ch] text-muted">{description}</p>
        {step !== undefined && <ol className="application-rail" aria-label="Application steps">
          {steps.map((label, index) => (
            <li key={label} aria-current={step === index + 1 ? 'step' : undefined}>
              <span className="application-number">{index + 1}</span>
              {index === 3 && campaignReady
                ? <Link to="/business/campaigns/new" className="capital-link">Create a campaign</Link>
                : <span>{label}</span>}
            </li>
          ))}
        </ol>}
        <div className="mt-5 min-w-0">{children}</div>
      </main>
      <PublicFooter />
    </div>
  );
}
