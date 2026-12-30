'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { notificationText, type NotificationKind, type NotificationParams, type Topic } from '@tabliya/contracts';
import { ApiError, apiUrl } from './http';
import { useLang } from './i18n';
import { chime, unlockSound } from './sound';
import { toast } from './toast';

type Listener = (topic: Topic | '*') => void;
const LiveContext = createContext<{ connected: boolean; listen: (l: Listener) => () => void }>({ connected: false, listen: () => () => {} });

const URGENT: NotificationKind[] = ['order.new', 'order.newDelivery', 'order.kitchen', 'call.bill', 'call.waiter', 'order.ready', 'order.readyStaff'];

/** One socket per screen. The server picks the rooms from the token. */
export function Live({ auth, sound = true, children }: {
  auth: { token?: string | null; screen?: string; slug?: string }; sound?: boolean; children: ReactNode;
}) {
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<Listener>());
  const { lang } = useLang();
  const langRef = useRef(lang);
  langRef.current = lang;
  const { token, screen, slug } = auth;

  useEffect(() => {
    const unlock = () => unlockSound();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (!token && !slug) return;
    const s: Socket = io(apiUrl(), { auth: { token, screen, slug }, transports: ['websocket', 'polling'] });
    const all = (t: Topic | '*') => listeners.current.forEach((l) => l(t));
    s.on('connect', () => { setConnected(true); all('*'); });
    s.on('disconnect', () => setConnected(false));
    s.on('change', (e: { topic: Topic }) => all(e.topic));
    s.on('notify', (n: { kind: NotificationKind; params: NotificationParams }) => {
      toast(notificationText(n.kind, n.params, langRef.current), 'alert');
      if (sound) chime(URGENT.includes(n.kind));
    });
    return () => { s.close(); setConnected(false); };
  }, [token, screen, slug, sound]);

  const listen = useCallback((l: Listener) => {
    listeners.current.add(l);
    return () => { listeners.current.delete(l); };
  }, []);

  return <LiveContext.Provider value={{ connected, listen }}>{children}</LiveContext.Provider>;
}

export const useConnection = () => useContext(LiveContext).connected;

export interface Loaded<T> { data: T | undefined; error: ApiError | null; loading: boolean; reload: () => Promise<void>; set: (v: T) => void }

/**
 * Loads data and keeps it fresh: refetches on matching change events, on reconnect,
 * when the tab comes back, and polls while the socket is down.
 */
export function useLive<T>(key: string | null, fetcher: () => Promise<T>, topics: Topic[] = []): Loaded<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; error: ApiError | null; loading: boolean }>({ key, error: null, loading: true });
  const { listen, connected } = useContext(LiveContext);
  const fn = useRef(fetcher);
  fn.current = fetcher;
  const seq = useRef(0);
  const watched = topics.join();

  const reload = useCallback(async () => {
    if (key === null) return;
    const mine = ++seq.current;
    try {
      const data = await fn.current();
      if (mine === seq.current) setState({ key, data, error: null, loading: false });
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(500, 'error', 'حصلت مشكلة', String(e));
      if (mine === seq.current) setState((s) => ({ key, data: s.key === key ? s.data : undefined, error, loading: false }));
    }
  }, [key]);

  useEffect(() => { void reload(); }, [reload]);

  useEffect(() => {
    if (!watched) return;
    return listen((t) => { if (t === '*' || watched.split(',').includes(t)) void reload(); });
  }, [listen, watched, reload]);

  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', visible);
    const poll = !connected && watched ? setInterval(() => void reload(), 8000) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', visible);
      clearInterval(poll);
    };
  }, [connected, watched, reload]);

  const fresh = state.key === key;
  return {
    data: fresh ? state.data : undefined, error: fresh ? state.error : null, loading: !fresh || state.loading, reload,
    set: (data: T) => { seq.current++; setState({ key, data, error: null, loading: false }); },
  };
}

/** Wraps a user action: prevents double taps and reports failures. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const { lang } = useLang();
  const run = useCallback(async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const out = await fn();
      if (success) toast(success, 'success');
      return out;
    } catch (e) {
      toast(e instanceof ApiError ? e.text(lang) : String(e), 'error');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [lang]);
  return { busy, run };
}
