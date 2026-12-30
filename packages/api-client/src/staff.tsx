'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { homeScreen, type LoginResult, type Me, type Permission } from '@tabliya/contracts';
import { ApiError, request, store } from './http';

interface StaffCtx {
  ready: boolean; token: string | null; me: Me | null;
  login: (email: string, password: string) => Promise<string>;
  logout: () => void;
  can: (p: Permission) => boolean;
  api: <T>(path: string, body?: unknown, method?: string) => Promise<T>;
}
const Ctx = createContext<StaffCtx | null>(null);

export function StaffProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);

  const logout = useCallback(() => {
    store.set('staff', null);
    setToken(null);
    setMe(null);
  }, []);

  useEffect(() => {
    const saved = store.get<LoginResult | null>('staff', null);
    if (!saved) return setReady(true);
    setToken(saved.token);
    setMe(saved.me);
    setReady(true);
    // Refresh permissions; keep the cached copy when the server is unreachable.
    request<Me>('/auth/me', { token: saved.token }).then(
      (fresh) => { setMe(fresh); store.set('staff', { token: saved.token, me: fresh }); },
      (e: ApiError) => { if (e.status === 401) logout(); },
    );
  }, [logout]);

  const value = useMemo<StaffCtx>(() => ({
    ready, token, me, logout,
    async login(email, password) {
      const res = await request<LoginResult>('/auth/login', { body: { email, password } });
      store.set('staff', res);
      setToken(res.token);
      setMe(res.me);
      return homeScreen(res.me.roleKey, res.me.permissions);
    },
    can: (p) => !!me?.permissions.includes(p),
    async api<T>(path: string, body?: unknown, method?: string) {
      try {
        return await request<T>(path, { token, body, method });
      } catch (e) {
        if ((e as ApiError).status === 401) logout();
        throw e;
      }
    },
  }), [ready, token, me, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStaff(): StaffCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('StaffProvider missing');
  return c;
}

export function useGate(permission: Permission) {
  const s = useStaff();
  const state = !s.ready ? 'loading' : !s.me ? 'anon' : s.can(permission) ? 'ok' : 'forbidden';
  return { ...s, state: state as 'loading' | 'anon' | 'forbidden' | 'ok' };
}
