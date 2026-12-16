import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../api/client';
import { getNotifications, type NotificationList } from '../api/notifications';
import { useSession } from '../auth/session';
import { NotificationContext, notificationSessionKey } from './notification-session';

export default function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, retry } = useSession();
  const userId = user?.id;
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<{ userId: string; data?: NotificationList; error: string }>();
  const [revision, setRevision] = useState(0);

  const recheckSession = useCallback(() => {
    request.current?.abort();
    setState(undefined);
    retry();
  }, [retry]);

  const onRequestError = useCallback((cause: unknown) => {
    if (!(cause instanceof ApiError) || cause.status !== 401) return false;
    recheckSession();
    return true;
  }, [recheckSession]);

  const refresh = useCallback(() => {
    if (!userId) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    getNotifications(userId, true, 1, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ userId, data, error: '' });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted || onRequestError(cause)) return;
      setState(previous => ({
        userId,
        data: previous?.userId === userId ? previous.data : undefined,
        error: 'Could not refresh notifications.',
      }));
    });
  }, [onRequestError, userId]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === notificationSessionKey) recheckSession();
    }
    function onFocus() {
      if (!userId) return;
      setState(undefined);
      setRevision(value => value + 1);
      refresh();
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) recheckSession();
    }
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [recheckSession, refresh, userId]);

  useEffect(() => {
    if (!userId) return;
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.clearInterval(timer);
      request.current?.abort();
    };
  }, [refresh, userId]);

  function onRead() {
    refresh();
    setRevision(value => value + 1);
  }

  const current = state?.userId === userId ? state : undefined;
  return <NotificationContext.Provider value={{ accountId: userId, data: current?.data, error: current?.error ?? '', revision, refresh, onRead, onRequestError }}>
    {children}
  </NotificationContext.Provider>;
}
