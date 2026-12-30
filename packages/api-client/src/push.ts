'use client';
import { useEffect, useState } from 'react';
import { request } from './http';
import { useLang } from './i18n';

export type PushState = 'unsupported' | 'ios-install' | 'off' | 'on' | 'denied';

const decode = (b64: string) => {
  const raw = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Web Push opt-in. In-page updates and sound keep working when this is unavailable. */
export function usePush(path: string, token: string | null | undefined) {
  const [state, setState] = useState<PushState>('unsupported');
  const [key, setKey] = useState<string | null>(null);
  const { lang } = useLang();

  useEffect(() => {
    if (!token) return;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches;
    request<{ key: string | null }>('/push/key').then(({ key }) => {
      if (!key) return;
      setKey(key);
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !window.isSecureContext)
        return setState(ios && !standalone ? 'ios-install' : 'unsupported');
      setState(Notification.permission === 'denied' ? 'denied' : 'off');
      void navigator.serviceWorker.getRegistration().then(async (r) => {
        const sub = await r?.pushManager.getSubscription();
        if (sub && Notification.permission === 'granted') await send(sub);
      });
    }, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, path]);

  async function send(sub: PushSubscription) {
    const json = sub.toJSON();
    try {
      await request(path, { token, body: { endpoint: json.endpoint, keys: json.keys, lang } });
      setState('on');
    } catch { setState('unsupported'); }
  }

  async function enable() {
    if (!key) return;
    if ((await Notification.requestPermission()) !== 'granted') return setState('denied');
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    await send(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decode(key) }));
  }

  return { state, enable };
}

/** Registers the service worker that caches the app shell (cashier and kiosk). */
export function usePwa() {
  useEffect(() => {
    if ('serviceWorker' in navigator && window.isSecureContext) void navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
}
