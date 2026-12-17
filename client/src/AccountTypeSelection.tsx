import { Link } from 'react-router';
import SiteHeader from './layout/SiteHeader';

export default function AccountTypeSelection() {
  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" className="page-container py-10 md:py-16" tabIndex={-1}>
        <div className="mx-auto max-w-3xl capital-arrive">
          <h1 className="capital-heading">Choose an account type</h1>
          <div className="account-choices mt-6 grid sm:grid-cols-2">
            <section className="flex flex-col p-5 sm:p-7">
              <h2 className="text-2xl font-bold">Investor</h2>
              <p className="mt-2 grow text-muted">Explore businesses and try buying units with a virtual balance.</p>
              <Link to="/investor/register" className="capital-button capital-action mt-5 self-start">Create investor account</Link>
            </section>
            <section className="flex flex-col p-5 sm:p-7">
              <h2 className="text-2xl font-bold">Business owner</h2>
              <p className="mt-2 grow text-muted">Verify your business and prepare a campaign for publication.</p>
              <Link to="/business/register" className="capital-button capital-action mt-5 self-start">Create business account</Link>
            </section>
          </div>
          <p className="mt-5 text-muted">Already have an account? <Link to="/login" className="capital-link">Log in</Link></p>
        </div>
      </main>
    </div>
  );
}
