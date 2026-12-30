'use client';
import { useState } from 'react';
import { notificationText, type NotificationView } from '@tabliya/contracts';
import { request } from './http';
import { useLang } from './i18n';
import { useLive } from './live';

/** Notification centre. `base` is '', '/session' or '/track'. */
export function useInbox(base: '' | '/session' | '/track', token: string | null | undefined, screen?: string) {
  const q = screen ? `?screen=${screen}` : '';
  const list = useLive(token ? `inbox:${base}:${token.slice(-12)}:${screen}` : null,
    () => request<NotificationView[]>(`${base}/notifications${q}`, { token }), ['notifications']);
  const { lang, time } = useLang();
  const [open, setOpen] = useState(false);
  const items = (list.data ?? []).map((n) => ({ ...n, text: notificationText(n.kind, n.params, lang), at: time(n.createdAt) }));
  const unread = items.filter((n) => !n.read).length;
  return {
    items, unread, open, loading: list.loading, error: list.error,
    toggle: () => {
      const next = !open;
      setOpen(next);
      if (next && unread) void request(`${base}/notifications/read${q}`, { method: 'POST', token, body: {} }).then(list.reload, () => {});
    },
    close: () => setOpen(false),
  };
}
