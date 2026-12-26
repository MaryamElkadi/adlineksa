'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: string;
}

const POLL_INTERVAL_MS = 30_000;

function timeAgo(value: string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  const format = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return format.format(-minutes, 'minute');
  if (minutes < 60 * 24) return format.format(-Math.round(minutes / 60), 'hour');
  return format.format(-Math.round(minutes / (60 * 24)), 'day');
}

export const NotificationBell: React.FC<{ signedIn: boolean }> = ({ signedIn }) => {
  const pathname = usePathname();
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // An admin session can outlive the cached user, and the panel is only reachable when signed in.
  const enabled = signedIn || (pathname.startsWith('/admin') && pathname !== '/admin/login');

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' });
      if (response.status === 401) {
        setItems([]);
        setUnreadCount(0);
      }
      if (!response.ok) return;
      const data = await response.json();
      setItems(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // Offline or server restart: the next poll retries.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void load();
    };
    refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      setItems([]);
      setUnreadCount(0);
      setOpen(false);
    };
  }, [enabled, load]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  if (!enabled) return null;

  const markRead = async (id?: string) => {
    setItems((current) => current.map((item) => (!id || item.id === id ? { ...item, read: true } : item)));
    setUnreadCount((count) => (id ? Math.max(0, count - 1) : 0));
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(id ? { id } : {}),
        keepalive: true,
      });
    } catch {
      // The next poll restores the real state.
    }
  };

  const openItem = async (item: NotificationItem) => {
    setOpen(false);
    if (!item.read) await markRead(item.id);
    if (!item.link) return;
    // Panel pages load their data and tab once on mount, so reload when already there.
    if (item.link.split('?')[0] === pathname) window.location.assign(item.link);
    else router.push(item.link);
  };

  return (
    <div ref={containerRef} className="sm:relative">
      <button
        type="button"
        onClick={() => {
          if (!open) void load();
          setOpen(!open);
        }}
        className="relative block p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-all"
        aria-label={unreadCount > 0 ? `الإشعارات، ${unreadCount} غير مقروءة` : 'الإشعارات'}
        aria-expanded={open}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -left-1 min-w-[16px] h-[16px] px-1 rounded-md bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute inset-x-4 top-16 z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white text-right shadow-xl sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="text-sm font-black text-slate-900">الإشعارات</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markRead()}
                className="text-xs font-bold text-amber-700 hover:text-amber-800"
              >
                تحديد الكل كمقروء
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500">لا توجد إشعارات حتى الآن.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void openItem(item)}
                    className={`block w-full px-4 py-3 text-right transition-colors hover:bg-slate-50 ${item.read ? '' : 'bg-amber-50'}`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={`text-xs text-slate-900 ${item.read ? 'font-semibold' : 'font-black'}`}>{item.title}</span>
                      <span className="shrink-0 text-[11px] text-slate-500">{timeAgo(item.createdAt)}</span>
                    </span>
                    <span className="mt-1 block break-words text-xs leading-relaxed text-slate-600">{item.message}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
