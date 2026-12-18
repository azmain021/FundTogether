import { createContext, useContext } from 'react';
import type { NotificationList } from '../api/notifications';
import { createRequestId } from '../api/request-id';

export const notificationSessionKey = 'fundtogether:notification-session';

export function signalNotificationSessionChanged() {
  try {
    window.localStorage.setItem(notificationSessionKey, createRequestId());
  } catch {
    // Focus checks and account-scoped requests still work when storage is unavailable.
  }
}

export const NotificationContext = createContext<{
  accountId?: string;
  data?: NotificationList;
  error: string;
  revision: number;
  refresh: () => void;
  onRead: () => void;
  onRequestError: (cause: unknown) => boolean;
} | null>(null);

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('NotificationProvider is required');
  return context;
}
