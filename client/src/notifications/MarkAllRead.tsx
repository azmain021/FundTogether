import { useState } from 'react';
import { markAllNotificationsRead } from '../api/notifications';
import { useNotifications } from './notification-session';

export default function MarkAllRead({ disabled, onComplete }: { disabled: boolean; onComplete?: () => void }) {
  const { accountId, onRead, onRequestError } = useNotifications();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function markAll() {
    if (!accountId || saving) return;
    setSaving(true);
    setError('');
    try {
      await markAllNotificationsRead(accountId);
      onComplete?.();
      onRead();
    } catch (cause: unknown) {
      if (!onRequestError(cause)) setError('Could not mark notifications as read. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return <div>
    <button type="button" disabled={!accountId || disabled || saving} onClick={() => void markAll()}
      className="text-sm font-semibold text-[#047857] hover:underline disabled:cursor-default disabled:text-[#526B82] disabled:no-underline">
      {saving ? 'Marking as read…' : 'Mark all as read'}
    </button>
    {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
  </div>;
}
