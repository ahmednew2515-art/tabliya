'use client';
import { useEffect, useState } from 'react';
import {
  PERMISSIONS, parsePounds, type CouponView, type FloorTable, type IngredientView, type Lang, type Menu, type MenuItem,
  type Permission, type RoleView, type Settings, type StaffUser, type Station, type Zone,
} from '@tabliya/contracts';
import type { Key } from './dict';
import { useLang } from './i18n';
import { useLive } from './live';
import { useStaff } from './staff';

/*
 * Admin forms are described as data. Each app renders these fields with its own components,
 * so behaviour and validation stay identical while the look differs.
 */
export type FieldType = 'text' | 'email' | 'password' | 'number' | 'money' | 'percent' | 'bool' | 'select';
export interface Field { name: string; label: Key; type: FieldType; options?: Array<{ value: string; label: string }>; optional?: boolean }
export type Form = Record<string, string | boolean>;
export interface Row { id: string; title: string; detail: string; muted?: boolean; raw: Record<string, unknown> }

interface Spec<T> {
  path: string;
  permission: Permission;
  fields: (x: Lookups, lang: Lang) => Field[];
  row: (r: T, h: Helpers) => Omit<Row, 'raw'>;
  blank: Form;
  canDelete?: boolean;
}
interface Lookups { waiters: StaffUser[]; roles: RoleView[]; stations: Station[] }
interface Helpers { money: (n: number) => string; name: (o: { nameAr: string; nameEn: string }) => string; lang: Lang; lookups: Lookups }

const opts = <T>(list: T[], value: (t: T) => string, label: (t: T) => string, empty?: string) => [
  ...(empty !== undefined ? [{ value: '', label: empty }] : []),
  ...list.map((t) => ({ value: value(t), label: label(t) })),
];
const names = [{ name: 'nameAr', label: 'nameAr', type: 'text' }, { name: 'nameEn', label: 'nameEn', type: 'text' }] as Field[];
const unitLabel = { G: ['جم', 'g'], ML: ['مل', 'ml'], PCS: ['قطعة', 'pcs'] } as const;
export const unitName = (u: keyof typeof unitLabel, lang: Lang) => unitLabel[u][lang === 'ar' ? 0 : 1];

export const RESOURCES = {
  tables: {
    path: 'tables', permission: 'tables.manage', canDelete: true,
    blank: { label: '', seats: '4', area: '', waiterId: '', active: true },
    fields: (x, lang) => [
      { name: 'label', label: 'tableNo', type: 'text' }, { name: 'seats', label: 'seats', type: 'number' },
      { name: 'area', label: 'area', type: 'text', optional: true },
      { name: 'waiterId', label: 'waiter', type: 'select', optional: true, options: opts(x.waiters, (w) => w.id, (w) => w.name, lang === 'ar' ? 'أي ويتر' : 'Any waiter') },
      { name: 'active', label: 'active', type: 'bool' },
    ],
    row: (t: FloorTable, h) => ({
      id: t.id, title: (h.lang === 'ar' ? 'ترابيزة ' : 'Table ') + t.label, muted: !t.active,
      detail: [t.area, `${t.seats} ${h.lang === 'ar' ? 'كراسي' : 'seats'}`, h.lookups.waiters.find((w) => w.id === t.waiterId)?.name].filter(Boolean).join(' · '),
    }),
  } as Spec<FloorTable>,
  users: {
    path: 'users', permission: 'staff.manage',
    blank: { name: '', email: '', phone: '', roleId: '', stationId: '', password: '', active: true },
    fields: (x, lang) => [
      { name: 'name', label: 'name', type: 'text' }, { name: 'email', label: 'email', type: 'email' },
      { name: 'phone', label: 'phone', type: 'text', optional: true },
      { name: 'roleId', label: 'role', type: 'select', options: opts(x.roles, (r) => r.id, (r) => (lang === 'ar' ? r.nameAr : r.nameEn), '—') },
      { name: 'stationId', label: 'station', type: 'select', optional: true, options: opts(x.stations, (s) => s.id, (s) => (lang === 'ar' ? s.nameAr : s.nameEn), '—') },
      { name: 'password', label: 'password', type: 'password', optional: true }, { name: 'active', label: 'active', type: 'bool' },
    ],
    row: (u: StaffUser, h) => {
      const role = h.lookups.roles.find((r) => r.id === u.roleId);
      return { id: u.id, title: u.name, muted: !u.active, detail: `${role ? h.name(role) : u.roleKey} · ${u.email}` };
    },
  } as Spec<StaffUser>,
  zones: {
    path: 'zones', permission: 'zones.manage', canDelete: true,
    blank: { nameAr: '', nameEn: '', fee: '', minOrder: '0', etaMin: '45', active: true },
    fields: () => [...names, { name: 'fee', label: 'deliveryFee', type: 'money' }, { name: 'minOrder', label: 'minOrder', type: 'money' }, { name: 'etaMin', label: 'etaMin', type: 'number' }, { name: 'active', label: 'active', type: 'bool' }],
    row: (z: Zone, h) => ({ id: z.id, title: h.name(z), muted: !z.active, detail: `${h.money(z.fee)} · ${z.etaMin} ${h.lang === 'ar' ? 'دقيقة' : 'min'}` }),
  } as Spec<Zone>,
  categories: {
    path: 'categories', permission: 'menu.manage', canDelete: true,
    blank: { nameAr: '', nameEn: '', sort: '0', active: true },
    fields: () => [...names, { name: 'sort', label: 'sortOrder', type: 'number' }, { name: 'active', label: 'active', type: 'bool' }],
    row: (c: Menu['categories'][number], h) => ({ id: c.id, title: h.name(c), muted: !c.active, detail: `#${c.sort}` }),
  } as Spec<Menu['categories'][number]>,
  stations: {
    path: 'stations', permission: 'menu.manage', blank: { nameAr: '', nameEn: '' }, fields: () => names,
    row: (s: Station, h) => ({ id: s.id, title: h.name(s), detail: h.lang === 'ar' ? s.nameEn : s.nameAr }),
  } as Spec<Station>,
  ingredients: {
    path: 'ingredients', permission: 'inventory.manage', canDelete: true,
    blank: { name: '', unit: 'G', lowAt: '0', unitCost: '0' },
    fields: (_x, lang) => [
      { name: 'name', label: 'name', type: 'text' },
      { name: 'unit', label: 'unit', type: 'select', options: (['G', 'ML', 'PCS'] as const).map((u) => ({ value: u, label: unitName(u, lang) })) },
      { name: 'lowAt', label: 'lowAt', type: 'number' }, { name: 'unitCost', label: 'unitCost', type: 'money' },
    ],
    row: (i: IngredientView, h) => ({
      id: i.id, title: i.name, muted: false,
      detail: `${i.stockQty.toLocaleString('en-US')} ${unitName(i.unit, h.lang)}${i.stockQty <= i.lowAt ? (h.lang === 'ar' ? ' · قرّب يخلص' : ' · low') : ''} · ${h.money(i.unitCost)}/${i.unit === 'PCS' ? unitName('PCS', h.lang) : i.unit === 'G' ? (h.lang === 'ar' ? 'كجم' : 'kg') : h.lang === 'ar' ? 'لتر' : 'L'}`,
    }),
  } as Spec<IngredientView>,
  coupons: {
    path: 'coupons', permission: 'coupons.manage', canDelete: true,
    blank: { code: '', nameAr: '', nameEn: '', type: 'PERCENT', value: '10', minSubtotal: '0', maxUses: '', autoApply: false, active: true },
    fields: (_x, lang) => [
      { name: 'code', label: 'couponCode', type: 'text' }, ...names,
      { name: 'type', label: 'discountType', type: 'select', options: [{ value: 'PERCENT', label: '%' }, { value: 'FIXED', label: lang === 'ar' ? 'مبلغ' : 'Amount' }] },
      { name: 'value', label: 'value', type: 'text' }, { name: 'minSubtotal', label: 'minOrder', type: 'money' },
      { name: 'maxUses', label: 'maxUses', type: 'number', optional: true }, { name: 'autoApply', label: 'autoApply', type: 'bool' },
      { name: 'active', label: 'active', type: 'bool' },
    ],
    row: (c: CouponView, h) => ({
      id: c.id, title: `${c.code} · ${h.name(c)}`, muted: !c.active,
      detail: `${c.type === 'PERCENT' ? `${c.value / 100}%` : h.money(c.value)}${c.autoApply ? (h.lang === 'ar' ? ' · عرض تلقائي' : ' · automatic') : ''} · ${c.usedCount}${c.maxUses ? `/${c.maxUses}` : ''}`,
    }),
  } as Spec<CouponView>,
} as const;
export type ResourceName = keyof typeof RESOURCES;

const toForm = (fields: Field[], raw: Record<string, unknown>): Form => {
  const out: Form = {};
  for (const f of fields) {
    const v = raw[f.name];
    if (f.type === 'bool') out[f.name] = !!v;
    else if (f.name === 'value') out[f.name] = String(Number(v ?? 0) / 100);
    else if (f.type === 'money') out[f.name] = v === undefined ? '' : String(Number(v) / 100);
    else out[f.name] = f.type === 'password' ? '' : String(v ?? '');
  }
  return out;
};

/** Returns the request body, or the name of the first bad field. */
export function toPayload(fields: Field[], form: Form): { body: Record<string, unknown> } | { bad: Field } {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const v = form[f.name];
    if (f.type === 'bool') { body[f.name] = !!v; continue; }
    const s = String(v ?? '').trim();
    if (!s && !f.optional) return { bad: f };
    if (f.type === 'money' || f.name === 'value') {
      // Percent coupons use basis points, which is the same ×100 scaling as money.
      const n = parsePounds(s || '0');
      if (n === null) return { bad: f };
      body[f.name] = n;
    } else if (f.type === 'number') {
      if (s && !/^\d+$/.test(s)) return { bad: f };
      body[f.name] = s ? Number(s) : null;
    } else if (f.name === 'waiterId' || f.name === 'stationId') body[f.name] = s || null;
    else body[f.name] = s;
  }
  return { body };
}

export function useLookups() {
  const { api, token, can } = useStaff();
  const users = useLive(token && (can('staff.manage') || can('tables.manage')) ? 'admin:users' : null, () => api<StaffUser[]>('/admin/users'));
  const roles = useLive(token && can('staff.manage') ? 'admin:roles' : null, () => api<RoleView[]>('/admin/roles'));
  const stations = useLive(token ? 'stations' : null, () => api<Station[]>('/stations'));
  return {
    lookups: { waiters: (users.data ?? []).filter((u) => u.active), roles: roles.data ?? [], stations: stations.data ?? [] },
    users, roles, stations,
  };
}

export function useResource(resource: ResourceName) {
  const spec = RESOURCES[resource] as unknown as Spec<Record<string, unknown>>;
  const { api, token } = useStaff();
  const h = useLang();
  const { lookups, users, roles, stations } = useLookups();
  const source = resource === 'categories' ? '/admin/menu' : resource === 'stations' ? '/stations' : `/admin/${spec.path}`;
  const list = useLive(token ? `res:${resource}` : null, async () => {
    const res = await api<unknown>(source);
    return (resource === 'categories' ? (res as Menu).categories : res) as Array<Record<string, unknown>>;
  }, resource === 'ingredients' ? ['stock', 'orders'] : resource === 'categories' ? ['menu'] : []);
  const [editing, setEditing] = useState<{ id: string | null; form: Form } | null>(null);
  useEffect(() => setEditing(null), [resource]);
  const fields = spec.fields(lookups, h.lang);
  const refresh = async () => { await list.reload(); await Promise.all([users.reload(), roles.reload(), stations.reload()]); };

  return {
    list, fields, editing, canDelete: !!spec.canDelete,
    rows: (list.data ?? []).map((raw): Row => ({ ...spec.row(raw, { money: h.money, name: h.name, lang: h.lang, lookups }), raw })),
    create: () => setEditing({ id: null, form: { ...spec.blank } }),
    edit: (row: Row) => setEditing({ id: row.id, form: toForm(fields, row.raw) }),
    change: (name: string, value: string | boolean) => setEditing((e) => e && { ...e, form: { ...e.form, [name]: value } }),
    cancel: () => setEditing(null),
    /** Returns an error message for an invalid form, otherwise saves. */
    async save(): Promise<string | null> {
      if (!editing) return null;
      const out = toPayload(fields, editing.form);
      if ('bad' in out) return `${h.t('checkField')}: ${h.t(out.bad.label)}`;
      await api(`/admin/${spec.path}${editing.id ? `/${editing.id}` : ''}`, out.body, editing.id ? 'PUT' : 'POST');
      setEditing(null);
      await refresh();
      return null;
    },
    async remove(id: string) {
      await api(`/admin/${spec.path}/${id}`, undefined, 'DELETE');
      setEditing(null);
      await refresh();
    },
  };
}

export const SETTINGS_FIELDS: Field[] = [
  ...names, { name: 'phone', label: 'phone', type: 'text', optional: true },
  { name: 'servicePct', label: 'servicePct', type: 'text' }, { name: 'vatPct', label: 'vatPct', type: 'text' },
  { name: 'lateAfterMin', label: 'lateAfter', type: 'number' }, { name: 'cancelAlertCount', label: 'cancelAlert', type: 'number' },
  { name: 'autoAcceptVerified', label: 'autoAccept', type: 'bool' },
];

export function useSettings() {
  const { api, token } = useStaff();
  const settings = useLive(token ? 'settings' : null, () => api<Settings>('/admin/settings'));
  const [form, setForm] = useState<Form | null>(null);
  useEffect(() => {
    const s = settings.data;
    if (s) setForm({
      nameAr: s.nameAr, nameEn: s.nameEn, phone: s.phone, servicePct: String(s.serviceBps / 100), vatPct: String(s.vatBps / 100),
      lateAfterMin: String(s.lateAfterMin), cancelAlertCount: String(s.cancelAlertCount), autoAcceptVerified: s.autoAcceptVerified,
    });
  }, [settings.data]);
  return {
    settings, form,
    change: (n: string, v: string | boolean) => setForm((f) => f && { ...f, [n]: v }),
    async save() {
      if (!form) return;
      const pct = (v: string | boolean) => parsePounds(String(v)) ?? -1;
      await api('/admin/settings', {
        nameAr: form.nameAr, nameEn: form.nameEn, phone: form.phone, serviceBps: pct(form.servicePct!), vatBps: pct(form.vatPct!),
        lateAfterMin: Number(form.lateAfterMin), cancelAlertCount: Number(form.cancelAlertCount), autoAcceptVerified: !!form.autoAcceptVerified,
      }, 'PUT');
      await settings.reload();
    },
  };
}

export function useRoles() {
  const { api, token, can } = useStaff();
  const roles = useLive(token ? 'admin:roleEdit' : null, () => api<RoleView[]>('/admin/roles'));
  return {
    roles, permissions: PERMISSIONS, editable: can('settings.manage'),
    async toggle(role: RoleView, p: Permission) {
      const permissions = role.permissions.includes(p) ? role.permissions.filter((x) => x !== p) : [...role.permissions, p];
      await api(`/admin/roles/${role.id}`, { permissions }, 'PUT');
      await roles.reload();
    },
  };
}

// ---------- menu items (nested options and recipe) ----------

export interface ItemDraft {
  id: string | null; nameAr: string; nameEn: string; descAr: string; descEn: string; price: string; categoryId: string; stationId: string;
  course: string; tags: string[]; imageId: string | null; active: boolean; available: boolean; sort: number;
  groups: Array<{ nameAr: string; nameEn: string; minSelect: number; maxSelect: number; modifiers: Array<{ nameAr: string; nameEn: string; price: string }> }>;
  recipe: Array<{ ingredientId: string; qty: string }>;
}

export function useMenuEditor() {
  const { api, token, can } = useStaff();
  const h = useLang();
  const menu = useLive(token ? 'adminMenu' : null, () => api<Menu>('/admin/menu'), ['menu']);
  const stations = useLive(token ? 'stations' : null, () => api<Station[]>('/stations'));
  const ingredients = useLive(token && can('inventory.manage') ? 'admin:ing' : null, () => api<IngredientView[]>('/admin/ingredients'));
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const patch = (p: Partial<ItemDraft>) => setDraft((d) => d && { ...d, ...p });

  async function open(item: MenuItem | null) {
    const recipe = item && can('inventory.manage') ? await api<Array<{ ingredientId: string; qty: number }>>(`/admin/items/${item.id}/recipe`) : [];
    setDraft({
      id: item?.id ?? null, nameAr: item?.nameAr ?? '', nameEn: item?.nameEn ?? '', descAr: item?.descAr ?? '', descEn: item?.descEn ?? '',
      price: item ? String(item.price / 100) : '', categoryId: item?.categoryId ?? menu.data?.categories[0]?.id ?? '',
      stationId: item?.stationId ?? stations.data?.[0]?.id ?? '', course: item?.course ?? 'MAIN', tags: item?.tags ?? [],
      imageId: item?.imageId ?? null, active: item?.active ?? true, available: item?.available ?? true, sort: item?.sort ?? 0,
      groups: item?.modifierGroups.map((g) => ({
        nameAr: g.nameAr, nameEn: g.nameEn, minSelect: g.minSelect, maxSelect: g.maxSelect,
        modifiers: g.modifiers.map((m) => ({ nameAr: m.nameAr, nameEn: m.nameEn, price: String(m.price / 100) })),
      })) ?? [],
      recipe: recipe.map((r) => ({ ingredientId: r.ingredientId, qty: String(r.qty) })),
    });
  }

  async function save(): Promise<string | null> {
    if (!draft) return null;
    const price = parsePounds(draft.price);
    if (!draft.nameAr.trim() || !draft.nameEn.trim()) return `${h.t('checkField')}: ${h.t('name')}`;
    if (price === null) return `${h.t('checkField')}: ${h.t('price')}`;
    const groups = draft.groups.map((g) => ({ ...g, modifiers: g.modifiers.map((m) => ({ ...m, price: parsePounds(m.price || '0') })) }));
    if (groups.some((g) => !g.nameAr || !g.nameEn || g.minSelect > g.maxSelect || g.minSelect > g.modifiers.length || !g.modifiers.length
      || g.modifiers.some((m) => !m.nameAr || !m.nameEn || m.price === null)))
      return `${h.t('checkField')}: ${h.t('options')}`;
    const { id, groups: _g, recipe, price: _p, ...rest } = draft;
    const saved = await api<MenuItem>(`/admin/items${id ? `/${id}` : ''}`, { ...rest, price, modifierGroups: groups }, id ? 'PUT' : 'POST');
    if (can('inventory.manage'))
      await api(`/admin/items/${saved.id}/recipe`, { lines: recipe.filter((r) => r.ingredientId && Number(r.qty) > 0).map((r) => ({ ingredientId: r.ingredientId, qty: Math.round(Number(r.qty)) })) }, 'PUT');
    setDraft(null);
    await menu.reload();
    return null;
  }

  return {
    menu, stations: stations.data ?? [], ingredients: ingredients.data ?? [], draft, open, patch, save, close: () => setDraft(null),
    addGroup: () => patch({ groups: [...(draft?.groups ?? []), { nameAr: '', nameEn: '', minSelect: 0, maxSelect: 1, modifiers: [{ nameAr: '', nameEn: '', price: '0' }] }] }),
    toggleTag: (tag: string) => draft && patch({ tags: draft.tags.includes(tag) ? draft.tags.filter((t) => t !== tag) : [...draft.tags, tag] }),
    async upload(file: File) {
      const body = new FormData();
      body.append('file', file);
      patch({ imageId: (await api<{ id: string }>('/admin/assets', body)).id });
    },
    async setAvailable(id: string, available: boolean) {
      await api(`/items/${id}/availability`, { available });
      await menu.reload();
    },
    async hide(id: string) {
      await api(`/admin/items/${id}`, undefined, 'DELETE');
      setDraft(null);
      await menu.reload();
    },
  };
}
