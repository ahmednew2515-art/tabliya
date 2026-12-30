'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { OrderView, StaffOrderInput } from '@tabliya/contracts';
import { ApiError, request, store } from './http';
import { toast } from './toast';

export interface Queued { body: StaffOrderInput; label: string; at: string; error?: string }

/**
 * Orders taken at the till while the server is unreachable. They are saved on the device and
 * sent later with the same idempotency key, so a lost response never creates a duplicate.
 */
export function useOutbox(token: string | null, owner: string) {
  const name = `outbox:${owner}`;
  const [queue, setQueue] = useState<Queued[]>([]);
  const flushing = useRef(false);
  const save = useCallback((q: Queued[]) => { store.set(name, q.length ? q : null); setQueue(q); }, [name]);
  useEffect(() => setQueue(store.get<Queued[]>(name, [])), [name]);

  const flush = useCallback(async () => {
    if (flushing.current || !token) return;
    flushing.current = true;
    try {
      for (const entry of store.get<Queued[]>(name, []).filter((q) => !q.error)) {
        try {
          await request('/orders', { token, body: entry.body });
          save(store.get<Queued[]>(name, []).filter((q) => q.body.idempotencyKey !== entry.body.idempotencyKey));
          toast(`✓ ${entry.label}`, 'success');
        } catch (e) {
          const err = e as ApiError;
          if (err.retryable || err.status === 401) break;
          // The server refused it (e.g. sold out): keep it visible for the cashier to decide.
          save(store.get<Queued[]>(name, []).map((q) => (q.body.idempotencyKey === entry.body.idempotencyKey ? { ...q, error: err.ar } : q)));
        }
      }
    } finally {
      flushing.current = false;
    }
  }, [token, name, save]);

  useEffect(() => {
    void flush();
    const timer = setInterval(() => void flush(), 4000);
    window.addEventListener('online', flush);
    return () => { clearInterval(timer); window.removeEventListener('online', flush); };
  }, [flush]);

  return {
    queue,
    async send(body: StaffOrderInput, label: string): Promise<{ queued: false; order: OrderView } | { queued: true }> {
      try {
        return { queued: false, order: await request<OrderView>('/orders', { token, body }) };
      } catch (e) {
        if (!(e as ApiError).retryable) throw e;
        save([...store.get<Queued[]>(name, []), { body, label, at: new Date().toISOString() }]);
        return { queued: true };
      }
    },
    drop: (key: string) => save(queue.filter((q) => q.body.idempotencyKey !== key)),
  };
}
