import { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { getMyBusiness } from '../api/businesses';
import type { Business } from '../api/types';

const destinationByStatus = {
  draft: '/business/documents',
  pending: '/business/review-status',
  changes_requested: '/business/review-status',
  rejected: '/business/review-status',
  approved: '/business/campaigns',
} satisfies Record<Business['verificationStatus'], string>;

export default function BusinessOwnerHome() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ destination: string } | { error: string }>();

  useEffect(() => {
    const controller = new AbortController();
    getMyBusiness(controller.signal).then(business => {
      if (controller.signal.aborted) return;
      setResult({ destination: business ? destinationByStatus[business.verificationStatus] : '/business/profile' });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setResult({ error: cause instanceof Error ? cause.message : 'Could not load your business.' });
    });
    return () => controller.abort();
  }, [attempt]);

  if (result && 'destination' in result) return <Navigate to={result.destination} replace />;

  return (
    <main className="grid min-h-screen place-items-center bg-[#F6F9FB] p-6 text-[#102A43]">
      {result ? (
        <div role="alert" className="max-w-md rounded-2xl bg-white p-8 text-center">
          <p>{result.error}</p>
          <button type="button" onClick={() => { setResult(undefined); setAttempt(previous => previous + 1); }} className="mt-5 rounded-xl bg-[#047857] px-5 py-3 text-sm font-bold text-white">Try again</button>
        </div>
      ) : <p role="status">Loading your business…</p>}
    </main>
  );
}
