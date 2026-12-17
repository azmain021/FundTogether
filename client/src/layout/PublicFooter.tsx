import { Link } from 'react-router';
import { accountHome } from '../api/auth';
import { useSession } from '../auth/session';
import { sample } from '../funding/sample';

export default function PublicFooter() {
  const { user, loading } = useSession();

  return (
    <footer className="public-footer print:hidden">
      <div className="page-container public-footer-main">
        <div className="public-footer-brand">
          <Link to={user ? accountHome[user.role] : '/'} className="public-wordmark"><img src="/favicon.svg" alt="" width="32" height="32" />FundTogether</Link>
          <p>Explore funding campaigns from Bangladeshi businesses.</p>
        </div>
        <nav aria-label="Footer" className="public-footer-nav">
          <div>
            <h2>Explore</h2>
            <ul role="list">
              <li><Link to="/#how-it-works">How funding works</Link></li>
              <li><Link to="/marketplace">Campaign marketplace</Link></li>
              <li><Link to={sample.href}>Try the sample</Link></li>
            </ul>
          </div>
          {!loading && <div>
            <h2>Account</h2>
            <ul role="list">
              {user ? <>
                <li><Link to={accountHome[user.role]}>My account</Link></li>
                {user.role === 'business_owner' && <li><Link to="/business/campaigns">Manage campaigns</Link></li>}
              </> : <>
                <li><Link to="/register">Create an account</Link></li>
                <li><Link to="/login">Log in</Link></li>
                <li><Link to="/business/register">Start a campaign</Link></li>
              </>}
            </ul>
          </div>}
        </nav>
      </div>
    </footer>
  );
}
