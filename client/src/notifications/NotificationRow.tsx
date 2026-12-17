import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { markNotificationRead, type NotificationItem } from '../api/notifications';
import { useNotifications } from './notification-session';

const dateFormat = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short' });

export default function NotificationRow({ item }: { item: NotificationItem }) {
  const { accountId, onRead, onRequestError } = useNotifications();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const destination = /^\/(?![/\\])[^\\\s]*$/.test(item.link) ? item.link : '/notifications';

  async function open(event: MouseEvent<HTMLAnchorElement>) {
    if (item.readAt || event.defaultPrevented) return;
    const sameTab = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (sameTab) event.preventDefault();
    if (!accountId || saving) return;

    setSaving(true);
    setError('');
    try {
      await markNotificationRead(accountId, item._id);
      onRead();
      if (sameTab) void navigate(destination);
    } catch (cause: unknown) {
      if (!onRequestError(cause)) setError('Could not mark this notification as read. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return <li className={`border-b border-divider last:border-b-0 ${item.readAt ? 'bg-white' : 'bg-capital-quiet'}`}>
    <Link to={destination} onClick={event => void open(event)} onAuxClick={event => {
      if (event.button === 1) void open(event);
    }} aria-busy={saving} className="block px-4 py-3 hover:bg-capital-quiet focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-semibold text-ink">{item.title}</span>
        {!item.readAt && <span className="text-xs font-semibold text-primary">Unread</span>}
      </div>
      <p className="mt-1 break-words text-sm text-muted">{item.message}</p>
      <time className="mt-1 block text-xs text-muted" dateTime={item.createdAt}>{dateFormat.format(new Date(item.createdAt))}</time>
    </Link>
    {error && <p role="alert" className="px-4 pb-3 text-sm text-red-700">{error}</p>}
  </li>;
}
