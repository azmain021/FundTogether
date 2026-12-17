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
  const inputClass = 'mt-2 h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4 text-sm outline-none focus:border-[#059669] focus:ring-4 focus:ring-[#059669]/10';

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
          {new URLSearchParams(window.location.search).get('registered') === '1' && <p role="status" className="mt-5 rounded-xl bg-[#ECFDF5] p-4 text-sm text-[#047857]">Account created. You can now log in.</p>}
          {new URLSearchParams(window.location.search).get('reset') === '1' && <p role="status" className="mt-5 rounded-xl bg-[#ECFDF5] p-4 text-sm text-[#047857]">Password updated. Log in with your new password, then <a href="/account/security" className="font-semibold underline">generate a new recovery code</a>.</p>}
          <form onSubmit={submit} className="mt-7 space-y-5" aria-busy={saving}>
            <fieldset disabled={saving} className="space-y-5">
              <label className="block text-sm font-semibold" htmlFor="login-email">Email address
                <input id="login-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} className={inputClass} />
              </label>
              <label className="block text-sm font-semibold" htmlFor="login-password">Password
                <input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} className={inputClass} />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-2 text-muted"><input type="checkbox" checked={showPassword} onChange={event => setShowPassword(event.target.checked)} className="accent-[#059669]" />Show password</label>
                <a href="/forgot-password" className="font-bold text-[#047857]">Forgot your password?</a>
              </div>
              {error && <p role="alert" className="rounded-xl bg-[#FEF2F2] p-4 text-sm text-[#B42318]">{error}</p>}
              <button type="submit" disabled={saving} className="capital-button capital-action w-full">{saving ? 'Logging in…' : 'Log in'}</button>
            </fieldset>
          </form>
          <p className="mt-6 text-sm text-muted">New to FundTogether? <a href="/register" className="font-bold text-[#047857]">Create an account</a></p>
        </div>
        <a href="/" className="mt-6 inline-block text-sm text-muted">← Back to home</a>
      </main>
    </div>
  );
}
