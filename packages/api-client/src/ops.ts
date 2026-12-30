'use client';
import { useEffect, useState } from 'react';
import type {
  CallView, DriverSummary, FloorTable, Menu, OrderView, ShiftView, Station, Zone,
} from '@tabliya/contracts';
import { useLive } from './live';
import { useStaff } from './staff';

export function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

export function elapsed(iso: string, now: number) {
  const s = Math.max(0, Math.floor((now - Date.parse(iso)) / 1000));
  return { minutes: Math.floor(s / 60), label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` };
}

export function useStaffMenu() {
  const { api, token } = useStaff();
  return useLive(token ? 'staffMenu' : null, () => api<Menu>('/staff/menu'), ['menu']);
}

export function useCashier() {
  const { api, token, can } = useStaff();
  const orders = useLive(token ? 'orders:open' : null, () => api<OrderView[]>('/orders'), ['orders']);
  const today = useLive(token ? 'orders:today' : null, () => api<OrderView[]>('/orders?scope=today'), ['orders']);
  const shift = useLive(token && can('shifts.use') ? 'shift' : null, () => api<{ shift: ShiftView | null }>('/shifts/current'), ['shift']);
  const drivers = useLive(token && can('delivery.manage') ? 'drivers' : null, () => api<DriverSummary[]>('/delivery/drivers'), ['delivery', 'shift', 'orders']);
  const list = orders.data ?? [];
  return {
    orders, today, shift, drivers,
    incoming: list.filter((o) => o.status === 'PENDING').reverse(),
    kitchen: list.filter((o) => o.status === 'ACCEPTED' || o.status === 'PREPARING').reverse(),
    ready: list.filter((o) => o.status === 'READY' || o.status === 'OUT_FOR_DELIVERY').reverse(),
    toPay: list.filter((o) => o.status === 'SERVED' || o.status === 'DELIVERED').reverse(),
  };
}

export function useKitchen() {
  const { api, token, me } = useStaff();
  const orders = useLive(token ? 'orders:kitchen' : null, () => api<OrderView[]>('/orders?scope=kitchen'), ['orders']);
  const stations = useLive(token ? 'stations' : null, () => api<Station[]>('/stations'));
  const menu = useStaffMenu();
  const [station, setStation] = useState('');
  useEffect(() => { if (me?.stationId) setStation(me.stationId); }, [me?.stationId]);

  const tickets = [...(orders.data ?? [])].reverse().flatMap((o) => {
    const items = o.items.filter((i) => !station || i.stationId === station);
    if (!items.length) return [];
    // A station's column depends on its own dishes, not on the slowest station.
    const column = items.every((i) => i.status === 'READY') ? 'ready' : items.some((i) => i.status !== 'QUEUED') ? 'cooking' : 'new';
    return [{ order: o, items, column: column as 'new' | 'cooking' | 'ready', since: o.acceptedAt ?? o.createdAt }];
  });
  return {
    orders, stations, menu, station, setStation,
    lateAfter: me?.lateAfterMin ?? 15,
    columns: (['new', 'cooking', 'ready'] as const).map((key) => ({ key, tickets: tickets.filter((t) => t.column === key) })),
    advance: (orderId: string, to: 'PREPARING' | 'READY') => api<OrderView>(`/orders/${orderId}/kitchen`, { to, stationId: station || undefined }),
    setAvailable: async (itemId: string, available: boolean) => {
      await api(`/items/${itemId}/availability`, { available });
      await menu.reload();
    },
  };
}

export function useFloor() {
  const { api, token } = useStaff();
  const tables = useLive(token ? 'floor' : null, () => api<FloorTable[]>('/floor'), ['floor', 'orders', 'calls']);
  const calls = useLive(token ? 'calls' : null, () => api<CallView[]>('/calls'), ['calls']);
  const ready = useLive(token ? 'orders:floor' : null, () => api<OrderView[]>('/orders'), ['orders']);
  return {
    tables, calls,
    ready: (ready.data ?? []).filter((o) => o.status === 'READY' && o.type === 'DINE_IN'),
    orders: ready.data ?? [],
    answer: async (id: string) => { await api(`/calls/${id}/done`, {}); await calls.reload(); },
    move: (sessionId: string, toTableId: string) => api(`/sessions/${sessionId}/move`, { toTableId }),
    close: (sessionId: string) => api(`/sessions/${sessionId}/close`, {}),
    serve: (orderId: string) => api(`/orders/${orderId}/serve`, {}),
  };
}

export function useDriver() {
  const { api, token, me } = useStaff();
  const data = useLive(token ? 'driver' : null, () => api<{ orders: OrderView[]; unsettled: number }>('/driver/orders'), ['orders', 'shift', 'delivery']);
  const orders = data.data?.orders ?? [];
  return {
    data, unsettled: data.data?.unsettled ?? 0,
    active: orders.filter((o) => ['ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'].includes(o.status)),
    done: orders.filter((o) => ['DELIVERED', 'PAID'].includes(o.status)),
    mine: (o: OrderView) => o.driverId === me?.id,
    out: async (id: string) => { await api(`/orders/${id}/out`, {}); await data.reload(); },
    delivered: async (id: string) => { await api(`/orders/${id}/delivered`, {}); await data.reload(); },
  };
}

export function useStaffZones() {
  const { api, token } = useStaff();
  return useLive(token ? 'staffZones' : null, () => api<Zone[]>('/staff/zones'));
}
