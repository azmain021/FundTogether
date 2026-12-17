import type { ReactNode } from 'react';
import { Link } from 'react-router';
import SiteHeader from '../layout/SiteHeader';

const steps = ['Account', 'Business profile', 'Documents and review', 'Campaign'];

export default function OnboardingLayout({ title, description, step, campaignReady = false, back, children }: {
  title: string;
  /** Link to the parent list on detail pages. */
  back?: { to: string; label: string };
  description: string;
  step?: number;
  campaignReady?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="page-container workspace-page">
        {back && <Link to={back.to} className="workspace-back">{back.label}</Link>}
        <h1 className="dashboard-title">{title}</h1>
        <p className="dashboard-subtitle max-w-[62ch]">{description}</p>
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
    </div>
  );
}
