import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import MarkAllRead from './MarkAllRead';
import NotificationRow from './NotificationRow';
import { useNotifications } from './notification-session';

const previewSize = 5;

export default function NotificationBell({ mobile }: { mobile: boolean }) {
  const { data, error, refresh } = useNotifications();
  const id = useId();
  const location = useLocation();
  const [openedOn, setOpenedOn] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = openedOn === location.key;
  const unread = data?.unreadCount;

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpenedOn(undefined);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpenedOn(undefined);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <div ref={root} className={mobile ? 'w-full' : 'relative'}>
    <button ref={button} type="button" aria-controls={open ? id : undefined} aria-expanded={open}
      aria-label={unread === undefined ? 'Notifications' : `Notifications, ${unread} unread`}
      onClick={() => {
        setOpenedOn(open ? undefined : location.key);
        if (!open) refresh();
      }}
      className="relative flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-[#334E68] hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-[#047857]">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0" />
      </svg>
      {mobile && <span>Notifications</span>}
      {!!unread && <span aria-hidden="true" className="min-w-5 rounded-full bg-[#047857] px-1 py-0.5 text-center text-[11px] leading-none text-white">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <section id={id} aria-label="Unread notifications" className={`z-50 overflow-hidden rounded-xl border border-[#DCE5EB] bg-white shadow-lg ${mobile ? 'mt-2 w-full' : 'absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] sm:w-80'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE5EB] p-4">
        <h2 className="text-sm font-bold text-[#102A43]">Unread notifications</h2>
        <MarkAllRead disabled={!unread} />
      </div>
      {error && <div role="alert" className="p-4 text-sm text-red-700">{error} <button type="button" onClick={refresh} className="font-semibold underline">Retry</button></div>}
      {!data && !error && <p role="status" className="p-4 text-sm text-[#526B82]">Loading notifications…</p>}
      {data?.items.length === 0 && <p className="p-4 text-sm text-[#526B82]">You’re all caught up.</p>}
      {!!data?.items.length && <ul className="max-h-72 overflow-y-auto">{data.items.slice(0, previewSize).map(item => <NotificationRow key={item._id} item={item} />)}</ul>}
      <Link to="/notifications" onClick={() => setOpenedOn(undefined)} className="block border-t border-[#DCE5EB] px-4 py-3 text-sm font-semibold text-[#047857] hover:bg-[#F1F5F9]">View all notifications</Link>
    </section>}
  </div>;
}
