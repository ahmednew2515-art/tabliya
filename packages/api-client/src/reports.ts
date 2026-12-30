'use client';
import { useState } from 'react';
import type { AuditEntry, Report, ShiftView } from '@tabliya/contracts';
import { useLive } from './live';
import { useStaff } from './staff';

const day = (back: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(Date.now() - back * 86_400_000);
export const RANGES = [{ key: 'today', back: 0 }, { key: 'week', back: 6 }, { key: 'month', back: 29 }] as const;

export function useReports() {
  const { api, token } = useStaff();
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('week');
  const from = day(RANGES.find((r) => r.key === range)!.back);
  const report = useLive(token ? `report:${from}` : null, () => api<Report>(`/admin/reports?from=${from}&to=${day(0)}`), ['orders', 'shift']);
  const ratings = useLive(token ? 'ratings' : null, () => api<Array<{ id: string; stars: number; comment: string; orderNumber: number; at: string }>>('/admin/ratings'));
  const shifts = useLive(token ? 'shifts' : null, () => api<ShiftView[]>('/shifts'), ['shift']);
  return { range, setRange, report, ratings, shifts };
}

export function useAudit() {
  const { api, token } = useStaff();
  return useLive(token ? 'audit' : null, () => api<AuditEntry[]>('/admin/audit'), ['orders', 'shift']);
}

export const ADMIN_TABS = [
  { key: 'reports', permission: 'reports.view' }, { key: 'menu', permission: 'menu.manage' }, { key: 'categories', permission: 'menu.manage' },
  { key: 'tables', permission: 'tables.manage' }, { key: 'users', permission: 'staff.manage' }, { key: 'zones', permission: 'zones.manage' },
  { key: 'ingredients', permission: 'inventory.manage' }, { key: 'coupons', permission: 'coupons.manage' },
  { key: 'stations', permission: 'menu.manage' }, { key: 'audit', permission: 'audit.view' }, { key: 'settings', permission: 'settings.manage' },
] as const;
export type AdminTab = (typeof ADMIN_TABS)[number]['key'];
