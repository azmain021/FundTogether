import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { accountHome } from '../api/auth';
import { getNotifications, type NotificationList } from '../api/notifications';
import AccountLinks from '../auth/AccountLinks';
import { useSession } from '../auth/session';
import MarkAllRead from './MarkAllRead';
import NotificationRow from './NotificationRow';
import { useNotifications } from './notification-session';

const pageButton = 'rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 font-semibold text-[#047857] disabled:opacity-50';

export default function NotificationsPage() {
  const { user } = useSession();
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

  return <div className="min-h-screen bg-[#F6F9FB] text-[#102A43]">
    <header className="border-b border-[#DCE5EB] bg-white">
      <div className="page-container flex min-h-16 flex-wrap items-center justify-between gap-4 py-3">
        <Link to="/" className="text-xl font-bold">Fund<span className="text-[#059669]">Together</span></Link>
        <AccountLinks />
      </div>
    </header>
    <main className="page-container py-10">
      <Link to={user ? accountHome[user.role] : '/'} className="text-sm font-semibold text-[#047857]">Back to account</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Notifications</h1>
        <MarkAllRead disabled={!unreadCount} onComplete={() => { if (unreadOnly) setPage(1); }} />
      </div>
      <label className="my-5 flex w-fit items-center gap-2 text-sm font-semibold text-[#334E68]">
        <input type="checkbox" checked={unreadOnly} onChange={event => {
          setUnreadOnly(event.target.checked);
          setPage(1);
        }} className="size-4 accent-[#047857]" /> Unread only
      </label>
      {!current && <p role="status" className="text-sm text-[#526B82]">Loading notifications…</p>}
      {current?.error && <p role="alert" className="text-sm text-red-700">{current.error} <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-semibold underline">Retry</button></p>}
      {items?.length === 0 && <p className="rounded-xl border border-[#DCE5EB] bg-white p-5 text-sm text-[#526B82]">
        {page > 1 ? 'No notifications on this page.' : unreadOnly ? 'You have no unread notifications.' : 'You have no notifications yet.'}
      </p>}
      {!!items?.length && <ul className="overflow-hidden rounded-xl border border-[#DCE5EB] bg-white">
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
