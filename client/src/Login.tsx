import SiteHeader from './layout/SiteHeader';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { accountHome, login } from './api/auth';
import { ApiError } from './api/client';
import { signalNotificationSessionChanged } from './notifications/notification-session';
import { useSession } from './auth/session';

export default function Login() {
  const { user: signedInUser } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputClass = 'mt-2 h-12 w-full rounded-xl border border-divider bg-white px-4 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-focus/10';

  // # User login
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const user = await login({ email, password });
      signalNotificationSessionChanged();
      window.location.replace(accountHome[user.role]);
    } catch (cause: unknown) {
      setError(cause instanceof ApiError && cause.details.length ? cause.details.join(' ') : cause instanceof Error ? cause.message : 'Could not log in. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  if (signedInUser) return <Navigate to={accountHome[signedInUser.role]} replace />;

  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-md px-4 py-8 sm:py-12">
        <div className="mt-8 rounded-xl border border-divider bg-white p-5 sm:p-8">
          <h1 className="mt-3 text-3xl font-bold">Log in to your account</h1>
          <p className="mt-3 text-sm leading-6 text-muted">Use the email and password you registered with.</p>
          {new URLSearchParams(window.location.search).get('registered') === '1' && <p role="status" className="mt-5 rounded-xl bg-capital-quiet p-4 text-sm text-primary">Account created. You can now log in.</p>}
          {new URLSearchParams(window.location.search).get('reset') === '1' && <p role="status" className="mt-5 rounded-xl bg-capital-quiet p-4 text-sm text-primary">Password updated. Log in with your new password, then <a href="/account/security" className="font-semibold underline">generate a new recovery code</a>.</p>}
          <form onSubmit={submit} className="mt-7 space-y-5" aria-busy={saving}>
            <fieldset disabled={saving} className="space-y-5">
              <label className="block text-sm font-semibold" htmlFor="login-email">Email address
                <input id="login-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} className={inputClass} />
              </label>
              <label className="block text-sm font-semibold" htmlFor="login-password">Password
                <input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} className={inputClass} />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex min-h-11 items-center gap-2 text-muted"><input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)} className="h-5 w-5 shrink-0 accent-primary" />Show password</label>
                <a href="/forgot-password" className="inline-flex min-h-11 items-center font-bold text-primary">Forgot your password?</a>
              </div>
              {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-error-text">{error}</p>}
              <button type="submit" disabled={saving} className="capital-button capital-action w-full">{saving ? 'Logging in…' : 'Log in'}</button>
            </fieldset>
          </form>
          <p className="mt-6 text-sm text-muted">New to FundTogether? <a href="/register" className="font-bold text-primary">Create an account</a></p>
        </div>
        <a href="/" className="mt-4 inline-flex min-h-11 items-center text-sm text-muted hover:text-primary">Back to home</a>
      </main>
    </div>
  );
}
