import { useEffect, useState } from 'react';
import { getNotifications, type NotificationList } from '../api/notifications';
import SiteHeader from '../layout/SiteHeader';
import MarkAllRead from './MarkAllRead';
import NotificationRow from './NotificationRow';
import { useNotifications } from './notification-session';

const pageButton = 'rounded-lg border border-divider bg-white px-4 py-2 font-semibold text-primary disabled:opacity-50';

export default function NotificationsPage() {
  const { accountId, data, revision, onRequestError } = useNotifications();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: NotificationList; error?: string }>();
  const queryKey = `${accountId}:${unreadOnly}:${page}:${revision}:${attempt}`;

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    getNotifications(accountId, unreadOnly, page, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key: queryKey, data });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted || onRequestError(cause)) return;
      setResult({ key: queryKey, error: 'Could not load notifications.' });
    });
    return () => controller.abort();
  }, [accountId, onRequestError, queryKey, unreadOnly, page]);

  const current = result?.key === queryKey ? result : undefined;
  const items = current?.data?.items;
  const unreadCount = current?.data?.unreadCount ?? data?.unreadCount ?? 0;

  return <div className="min-h-screen bg-canvas text-ink">
    <SiteHeader />
    <main id="main-content" tabIndex={-1} className="page-container workspace-page">
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <h1 className="dashboard-title">Notifications</h1>
        <MarkAllRead disabled={!unreadCount} onComplete={() => { if (unreadOnly) setPage(1); }} />
      </div>
      <label className="my-3 flex min-h-11 w-fit items-center gap-2 text-sm font-semibold text-muted">
        <input type="checkbox" checked={unreadOnly} onChange={event => {
          setUnreadOnly(event.target.checked);
          setPage(1);
        }} className="size-5 shrink-0 accent-primary" /> Unread only
      </label>
      {!current && <p role="status" className="text-sm text-muted">Loading notifications…</p>}
      {current?.error && <p role="alert" className="text-sm text-red-700">{current.error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-semibold underline">Retry</button></p>}
      {items?.length === 0 && <p className="rounded-xl border border-divider bg-white p-5 text-sm text-muted">
        {page > 1 ? 'No notifications on this page.' : unreadOnly ? 'You have no unread notifications.' : 'You have no notifications yet.'}
      </p>}
      {!!items?.length && <ul className="overflow-hidden rounded-xl border border-divider bg-white">
        {items.map(item => <NotificationRow key={item._id} item={item} />)}
      </ul>}
      {(page > 1 || current?.data?.hasNext) && <nav aria-label="Notification pages" className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button type="button" className={pageButton} disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page}</span>
        <button type="button" className={pageButton} disabled={!current?.data?.hasNext} onClick={() => setPage(value => value + 1)}>Next</button>
      </nav>}
    </main>
  </div>;
}
