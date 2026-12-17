import SiteHeader from '../layout/SiteHeader';
import { useState, type FormEvent } from 'react';
import { accountHome, createRecoveryCode } from '../api/auth';
import RecoveryCodeNotice from './RecoveryCodeNotice';
import { useSession } from './session';

export default function AccountSecurity() {
  const { user } = useSession();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setError('');
    setWorking(true);
    try {
      const result = await createRecoveryCode(password);
      setPassword('');
      setCode(result.recoveryCode);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate a recovery code.');
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="capital-site">
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-md px-4 py-8 sm:py-12">
        <a href={user ? accountHome[user.role] : '/'} className="text-sm font-bold text-[#047857]">Back to your account</a>
        <div className="mt-6 rounded-xl border border-divider bg-white p-5 sm:p-8">
          <h1 className="text-3xl font-bold">Account security</h1>
          {code ? <RecoveryCodeNotice code={code} /> : (
            <form onSubmit={submit} className="mt-5 space-y-5" aria-busy={working}>
              <p className="text-sm leading-6 text-muted">Generate a recovery code to reset your password. A new code replaces your previous one.</p>
              <label className="block text-sm font-semibold">
                Current password
                <input type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} disabled={working} className="mt-2 h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4 text-sm outline-none focus:border-[#059669] focus:ring-4 focus:ring-[#059669]/10" />
              </label>
              {error && <p role="alert" className="rounded-xl bg-[#FEF2F2] p-4 text-sm text-[#B42318]">{error}</p>}
              <button type="submit" disabled={working} className="capital-button capital-action w-full">
                {working ? 'Generating…' : 'Generate recovery code'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
