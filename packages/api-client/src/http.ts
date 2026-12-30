import type { Lang } from '@tabliya/contracts';

declare global {
  interface Window { __TABLIYA__?: { api?: string; web?: string } }
}

/** Configured at runtime; on a LAN with no configuration the API is on the same host, port 4000. */
export function apiUrl(): string {
  if (typeof window === 'undefined') return '';
  return window.__TABLIYA__?.api || `${window.location.protocol}//${window.location.hostname}:4000`;
}
export function webUrl(): string {
  return (typeof window !== 'undefined' && (window.__TABLIYA__?.web || window.location.origin)) || '';
}
export const imageUrl = (id: string | null | undefined) => (id ? `${apiUrl()}/assets/${id}` : undefined);

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly ar: string, readonly en: string) {
    super(en);
  }
  text(lang: Lang) {
    return lang === 'ar' ? this.ar : this.en;
  }
  /** The request may not have reached the server, so it is safe to retry with the same key. */
  get retryable() {
    return this.status === 0 || this.status >= 500;
  }
}

export async function request<T>(path: string, opts: { method?: string; token?: string | null; body?: unknown } = {}): Promise<T> {
  const form = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(apiUrl() + path, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(opts.token && { Authorization: `Bearer ${opts.token}` }),
        ...(opts.body !== undefined && !form && { 'Content-Type': 'application/json' }),
      },
      body: opts.body === undefined ? undefined : form ? (opts.body as FormData) : JSON.stringify(opts.body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError(0, 'offline', 'مفيش اتصال بالسيرفر', 'Cannot reach the server');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.code ?? 'error', data?.message ?? 'حصلت مشكلة', data?.messageEn ?? 'Something went wrong');
  return data as T;
}

export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(`tabliya:${key}`);
      return v === null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(`tabliya:${key}`);
      else localStorage.setItem(`tabliya:${key}`, JSON.stringify(value));
    } catch { /* private mode: keep working without persistence */ }
  },
};
