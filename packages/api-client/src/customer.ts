'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  lineTotal, splitEvenly, splitProportionally, uid, type AssistantInput, type AssistantReply, type Bill, type CallType, type Cart,
  type LineInput, type Menu, type MenuItem, type OrderView, type PlacedOrder, type SessionView, type TableJoin, type Zone,
} from '@tabliya/contracts';
import { ApiError, request, store } from './http';
import { useLive } from './live';

export const usePublicMenu = (slug: string | null) =>
  useLive(slug ? `menu:${slug}` : null, () => request<Menu>(`/public/restaurants/${slug}/menu`), ['menu']);

// ---------- choosing options ----------

export function itemPrice(item: MenuItem, modifierIds: string[], qty = 1) {
  const modifiersPrice = item.modifierGroups.flatMap((g) => g.modifiers).filter((m) => modifierIds.includes(m.id)).reduce((s, m) => s + m.price, 0);
  return lineTotal({ unitPrice: item.price, modifiersPrice, qty });
}
export const needsChoice = (item: MenuItem) => item.modifierGroups.some((g) => g.minSelect > 0);

/** State of the "customise this dish" screen. */
export function useItemOptions(item: MenuItem | null) {
  const [selected, setSelected] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  useEffect(() => {
    // Preselect the first option of single required groups so one tap can add.
    setSelected(item?.modifierGroups.filter((g) => g.minSelect === 1 && g.maxSelect === 1)
      .flatMap((g) => g.modifiers.find((m) => m.available)?.id ?? []) ?? []);
    setQty(1);
    setNote('');
  }, [item?.id]);
  return {
    selected, qty, note, setNote,
    setQty: (n: number) => setQty(Math.min(50, Math.max(1, n))),
    toggle(groupId: string, modifierId: string) {
      const g = item?.modifierGroups.find((x) => x.id === groupId);
      if (!g) return;
      setSelected((cur) => {
        const inGroup = cur.filter((id) => g.modifiers.some((m) => m.id === id));
        const others = cur.filter((id) => !inGroup.includes(id));
        if (inGroup.includes(modifierId)) return g.maxSelect === 1 && g.minSelect === 1 ? cur : cur.filter((id) => id !== modifierId);
        if (g.maxSelect === 1) return [...others, modifierId];
        return inGroup.length >= g.maxSelect ? cur : [...cur, modifierId];
      });
    },
    valid: !!item && item.available && item.modifierGroups.every((g) => {
      const n = g.modifiers.filter((m) => selected.includes(m.id)).length;
      return n >= g.minSelect && n <= g.maxSelect;
    }),
    total: item ? itemPrice(item, selected, qty) : 0,
    line: (): LineInput => ({ itemId: item!.id, qty, modifierIds: selected, note: note.trim() || undefined }),
  };
}

// ---------- dine-in table ----------

interface Seat { token: string; guestId: string; guestName: string; sessionId: string }

export function useTable(qrToken: string) {
  const [join, setJoin] = useState<TableJoin | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const joining = useRef(false);

  const enter = useCallback(async (fresh = false) => {
    if (joining.current) return;
    joining.current = true;
    try {
      const seat = store.get<Seat | null>(`seat:${qrToken}`, null);
      const guestId = store.get<string | null>('guest', null) ?? undefined;
      const res = await request<TableJoin>(`/public/tables/${qrToken}/join`, {
        body: { guestId: fresh ? undefined : guestId, guestName: seat?.guestName },
      });
      store.set('guest', res.guestId);
      store.set(`seat:${qrToken}`, { token: res.token, guestId: res.guestId, guestName: res.guestName, sessionId: res.sessionId });
      setJoin(res);
      setError(null);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      joining.current = false;
    }
  }, [qrToken]);

  useEffect(() => { void enter(); }, [enter]);
  return { join, error, retry: () => enter(), rejoin: () => enter() };
}

/** Everything a seated guest can see and do. Render inside <Live auth={{ token }}>. */
export function useSeat(join: TableJoin) {
  const { token } = join;
  const opts = { token };
  const menu = usePublicMenu(join.restaurant.slug);
  const session = useLive(`session:${join.sessionId}`, () => request<SessionView>('/session', opts), ['orders', 'calls', 'floor']);
  const cart = useLive(`cart:${join.sessionId}`, () => request<Cart>('/session/cart', opts), ['cart', 'menu', 'floor']);
  const orderKey = `orderKey:${join.sessionId}`;

  const actions = useMemo(() => ({
    async add(line: LineInput) {
      cart.set(await request<Cart>('/session/cart/items', { token, body: line }));
    },
    async setQty(lineId: string, qty: number) {
      cart.set(await request<Cart>(`/session/cart/items/${lineId}`, { token, method: 'PATCH', body: { qty } }));
    },
    async submit(note?: string, couponCode?: string) {
      // The key survives a failed attempt, so retrying cannot create a second order.
      const idempotencyKey = store.get<string | null>(orderKey, null) ?? uid();
      store.set(orderKey, idempotencyKey);
      try {
        const order = await request<OrderView>('/session/orders', { token, body: { idempotencyKey, note, couponCode: couponCode || undefined } });
        store.set(orderKey, null);
        void session.reload();
        void cart.reload();
        return order;
      } catch (e) {
        if (!(e as ApiError).retryable) store.set(orderKey, null);
        throw e;
      }
    },
    async call(type: CallType) {
      await request('/session/calls', { token, body: { type } });
      void session.reload();
    },
    async payDemo(amount: number) {
      session.set(await request<SessionView>('/session/pay-demo', { token, body: { amount, idempotencyKey: uid() } }));
    },
    async rate(orderId: string, stars: number, comment?: string) {
      await request(`/session/orders/${orderId}/rating`, { token, body: { stars, comment } });
      void session.reload();
    },
  }), [token, orderKey, cart, session]);

  return { menu, session, cart, ...actions, itemCount: cart.data?.lines.reduce((s, l) => s + l.qty, 0) ?? 0 };
}

/** Splitting the bill: equally, or by what each guest ordered. */
export function billShares(session: SessionView, people: number) {
  const equal = session.remaining > 0 ? splitEvenly(session.remaining, people) : [];
  const byGuest = new Map<string, number>();
  for (const o of session.orders)
    if (o.status !== 'REJECTED' && o.status !== 'CANCELLED')
      for (const i of o.items) byGuest.set(i.guestName || '—', (byGuest.get(i.guestName || '—') ?? 0) + i.lineTotal);
  const names = [...byGuest.keys()];
  // Service, tax and discounts are shared in proportion to each person's dishes.
  const parts = splitProportionally(session.total, names.map((n) => byGuest.get(n)!));
  return { equal, byGuest: names.map((name, i) => ({ name, amount: parts[i]! })) };
}

// ---------- local cart (delivery, takeaway, kiosk, point of sale) ----------

export interface LocalLine extends LineInput { key: string }

export function useLocalCart(name: string, menu: Menu | undefined) {
  const [lines, setLines] = useState<LocalLine[]>([]);
  const loaded = useRef(false);
  useEffect(() => {
    setLines(store.get<LocalLine[]>(`cart:${name}`, []));
    loaded.current = true;
  }, [name]);
  useEffect(() => { if (loaded.current) store.set(`cart:${name}`, lines.length ? lines : null); }, [name, lines]);

  const detailed = lines.flatMap((l) => {
    const item = menu?.items.find((i) => i.id === l.itemId);
    if (!item) return [];
    const mods = item.modifierGroups.flatMap((g) => g.modifiers).filter((m) => l.modifierIds?.includes(m.id));
    return [{ ...l, item, mods, total: itemPrice(item, l.modifierIds ?? [], l.qty), available: item.available }];
  });
  return {
    lines: detailed,
    count: detailed.reduce((s, l) => s + l.qty, 0),
    subtotal: detailed.reduce((s, l) => s + l.total, 0),
    add(line: LineInput) {
      setLines((cur) => {
        const same = cur.find((c) => c.itemId === line.itemId && (c.note ?? '') === (line.note ?? '')
          && [...(c.modifierIds ?? [])].sort().join() === [...(line.modifierIds ?? [])].sort().join());
        return same
          ? cur.map((c) => (c === same ? { ...c, qty: Math.min(50, c.qty + line.qty) } : c))
          : [...cur, { ...line, key: uid(6) }];
      });
    },
    setQty(key: string, qty: number) {
      setLines((cur) => (qty <= 0 ? cur.filter((c) => c.key !== key) : cur.map((c) => (c.key === key ? { ...c, qty: Math.min(50, qty) } : c))));
    },
    clear: () => setLines([]),
    payload: (): LineInput[] => detailed.map(({ itemId, qty, modifierIds, note }) => ({ itemId, qty, modifierIds, note })),
  };
}

// ---------- delivery and takeaway ----------

export interface Tracked { id: string; token: string; number: number; slug: string; at: string }
export const trackedOrders = () => store.get<Tracked[]>('tracked', []);
const remember = (t: Tracked) => store.set('tracked', [t, ...trackedOrders().filter((x) => x.id !== t.id)].slice(0, 10));

export interface Checkout {
  type: 'DELIVERY' | 'TAKEAWAY'; name: string; phone: string; address: string; zoneId: string; note: string; couponCode: string;
}

export function useOnlineOrder(slug: string, kiosk = false) {
  const menu = usePublicMenu(slug);
  const zones = useLive(`zones:${slug}`, () => request<Zone[]>(`/public/restaurants/${slug}/zones`));
  const cart = useLocalCart(`${kiosk ? 'kiosk' : 'online'}:${slug}`, menu.data);
  const [form, setForm] = useState<Checkout>({ type: 'DELIVERY', name: '', phone: '', address: '', zoneId: '', note: '', couponCode: '' });
  useEffect(() => {
    const saved = store.get<Partial<Checkout>>('me', {});
    setForm((f) => ({ ...f, ...(kiosk ? { type: 'TAKEAWAY' as const } : saved), couponCode: '', note: '' }));
  }, [kiosk]);
  const [quote, setQuote] = useState<{ bill?: Bill; error?: ApiError }>({});
  const payload = JSON.stringify([cart.payload(), form.type, form.zoneId, form.couponCode]);
  useEffect(() => {
    if (!cart.count || (form.type === 'DELIVERY' && !form.zoneId)) return setQuote({});
    const timer = setTimeout(() => {
      request<Bill>(`/public/restaurants/${slug}/quote`, {
        body: { type: form.type, lines: cart.payload(), zoneId: form.zoneId || undefined, couponCode: form.couponCode || undefined },
      }).then((bill) => setQuote({ bill }), (error) => setQuote({ error }));
    }, 300);
    return () => clearTimeout(timer);
  }, [payload, cart.count]);

  const zone = zones.data?.find((z) => z.id === form.zoneId);
  const phoneOk = /^\+?\d{8,15}$/.test(form.phone.trim());
  const missing: Array<'name' | 'phone' | 'zone' | 'address'> = [
    ...(!form.name.trim() ? ['name' as const] : []),
    ...(!phoneOk ? ['phone' as const] : []),
    ...(form.type === 'DELIVERY' && !form.zoneId ? ['zone' as const] : []),
    ...(form.type === 'DELIVERY' && !form.address.trim() ? ['address' as const] : []),
  ];

  async function place(): Promise<PlacedOrder> {
    const keyName = `orderKey:${slug}`;
    const idempotencyKey = store.get<string | null>(keyName, null) ?? uid();
    store.set(keyName, idempotencyKey);
    try {
      const res = await request<PlacedOrder>(`/public/restaurants/${slug}/orders`, {
        body: {
          idempotencyKey, type: form.type, kiosk: kiosk || undefined, lines: cart.payload(), note: form.note || undefined,
          couponCode: form.couponCode || undefined, zoneId: form.type === 'DELIVERY' ? form.zoneId : undefined,
          customer: { name: form.name.trim(), phone: form.phone.trim(), address: form.type === 'DELIVERY' ? form.address.trim() : undefined },
        },
      });
      store.set(keyName, null);
      if (!kiosk) {
        store.set('me', { name: form.name, phone: form.phone, address: form.address, zoneId: form.zoneId, type: form.type });
        remember({ id: res.order.id, token: res.token, number: res.order.number, slug, at: new Date().toISOString() });
      }
      cart.clear();
      return res;
    } catch (e) {
      if (!(e as ApiError).retryable) store.set(keyName, null);
      throw e;
    }
  }

  // The server enforces this too; showing it early saves a rejected order.
  const shortOfMin = form.type === 'DELIVERY' && zone ? Math.max(0, zone.minOrder - cart.subtotal) : 0;

  return { menu, zones, cart, form, setForm: (patch: Partial<Checkout>) => setForm((f) => ({ ...f, ...patch })), zone, quote, missing, shortOfMin, place };
}

export function useTracking(orderId: string) {
  const [tracked, setTracked] = useState<Tracked | null | undefined>(undefined);
  useEffect(() => setTracked(trackedOrders().find((t) => t.id === orderId) ?? null), [orderId]);
  const token = tracked?.token;
  const order = useLive(token ? `track:${orderId}` : null, () => request<OrderView>('/track', { token }), ['orders']);
  return {
    tracked, token, order,
    async cancel() { order.set(await request<OrderView>('/track/cancel', { token, body: {} })); },
    async rate(stars: number, comment?: string) {
      await request('/track/rating', { token, body: { stars, comment } });
      await order.reload();
    },
  };
}

// ---------- assistant ----------

export function useAssistant(slug: string) {
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  return {
    reply, busy, error, reset: () => setReply(null),
    async ask(input: AssistantInput) {
      setBusy(true);
      setError(null);
      try {
        setReply(await request<AssistantReply>(`/public/restaurants/${slug}/assistant`, { body: input }));
      } catch (e) {
        setError(e as ApiError);
      } finally {
        setBusy(false);
      }
    },
  };
}

/** The steps a customer watches, and how far the order has got. */
export function trackSteps(order: Pick<OrderView, 'type' | 'status'>) {
  const steps = order.type === 'DELIVERY'
    ? (['PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const)
    : (['PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] as const);
  const index = order.status === 'PAID' ? steps.length - 1 : steps.indexOf(order.status as never);
  return { steps, index, stopped: order.status === 'REJECTED' || order.status === 'CANCELLED' };
}
