import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { accountHome } from '../api/auth';
import AccountLinks from '../auth/AccountLinks';
import { useSession } from '../auth/session';
import NotificationBell from '../notifications/NotificationBell';

const destinations = {
  business_owner: [
    ['/business', 'Overview'], ['/business/profile', 'Profile'], ['/business/review-status', 'Application'],
    ['/business/campaigns', 'Campaigns'], ['/business/analytics', 'Analytics'],
  ],
  investor: [
    ['/investor', 'Overview'], ['/investor/portfolio', 'Portfolio'], ['/investor/history', 'History'],
    ['/investor/wallet', 'Wallet'], ['/investor/watchlist', 'Watchlist'],
  ],
  admin: [
    ['/admin', 'Overview'], ['/admin/applications', 'Applications'], ['/admin/profile-changes', 'Profile changes'],
    ['/admin/campaigns', 'Campaign reviews'], ['/admin/audit-events', 'Audit trail'], ['/admin/reports', 'Reports'],
  ],
} as const;

export default function SiteHeader() {
  const { key, pathname } = useLocation();
  const { user, loading } = useSession();
  const [openKey, setOpenKey] = useState<string>();
  const toggle = useRef<HTMLButtonElement>(null);
  const open = openKey === key;
  const workspace = user && !pathname.endsWith('/register') &&
    ['/business', '/investor', '/admin', '/notifications', '/account/security'].some(path => pathname === path || pathname.startsWith(`${path}/`));

  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpenKey(undefined);
      toggle.current?.focus();
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [open]);

  return (
    <header className="public-header print:hidden">
      <a className="skip-content" href="#main-content" onClick={event => {
        const main = document.getElementById('main-content');
        if (!main) return;
        event.preventDefault();
        main.focus();
      }}>Skip to content</a>
      <div className="page-container public-header-row">
        <Link to={user ? accountHome[user.role] : '/'} className="public-wordmark">
          <img src="/favicon.svg" alt="" width="32" height="32" />
          FundTogether
        </Link>
        <nav className="public-nav" aria-label="Main navigation">
          <Link to={pathname === '/' ? '#how-it-works' : '/#how-it-works'} className="public-nav-link">How it works</Link>
          <NavLink to="/marketplace" className="public-nav-link">Marketplace</NavLink>
          {!loading && !user && <NavLink to="/business/register" className="public-nav-link">Start a campaign</NavLink>}
        </nav>
        <div className="public-account"><AccountLinks /></div>
        <div className="compact-toggle items-center gap-1">
          {user && <NotificationBell mobile={false} />}
          <button ref={toggle} className="capital-button" type="button" aria-expanded={open}
            aria-controls="public-menu" onClick={() => setOpenKey(open ? undefined : key)}>
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>
      <div id="public-menu" className="compact-menu" hidden={!open}>
        <nav className="page-container" aria-label="Mobile navigation">
          <Link to={pathname === '/' ? '#how-it-works' : '/#how-it-works'} className="public-nav-link">How it works</Link>
          <NavLink to="/marketplace" className="public-nav-link">Marketplace</NavLink>
          {!loading && !user && <NavLink to="/business/register" className="public-nav-link">Start a campaign</NavLink>}
          <AccountLinks mobile showNotifications={false} />
        </nav>
      </div>
      {workspace && <nav className="workspace-nav" aria-label="Workspace">
        <div className="page-container flex flex-wrap gap-x-4 md:gap-x-7">
          {destinations[user.role].map(([href, label], index) => <NavLink key={href} to={href} end={index === 0}
            className="workspace-nav-link">{label}</NavLink>)}
        </div>
      </nav>}
    </header>
  );
}
