import { useEffect, type ReactNode } from 'react';
import type { SessionUser } from '../api/auth';
import { useSession } from './session';

export default function SessionGate({ children, roles }: { children: ReactNode; roles?: SessionUser['role'][] }) {
  const { user, loading, error, retry } = useSession();

  useEffect(() => {
    if (!loading && !error && !user) {
      window.location.replace('/login');
    }
  }, [user, loading, error]);

  if (loading || (!user && !error)) {
    return <div role="status" className="grid min-h-screen place-items-center bg-canvas text-sm text-muted">Checking your session…</div>;
  }
  if (error) {
    return <div className="grid min-h-screen place-items-center bg-canvas p-6"><div role="alert" className="max-w-md rounded-2xl bg-white p-8 text-center"><p>{error}</p><button onClick={retry} className="mt-5 rounded-xl bg-primary px-5 py-3 font-bold text-white">Try again</button><a href="/" className="mt-4 block text-sm text-muted">Back to home</a></div></div>;
  }
  if (roles && (!user || !roles.includes(user.role))) {
    const title = roles.length === 1 && roles[0] === 'business_owner'
      ? 'Business owner account required' : 'This page is unavailable for your account';
    return <div className="grid min-h-screen place-items-center bg-canvas p-6"><div className="rounded-2xl bg-white p-8 text-center"><h1 className="text-xl font-bold">{title}</h1><a href="/marketplace" className="mt-5 block text-primary">Back to marketplace</a></div></div>;
  }
  return children;
}
