import { Prisma } from '@prisma/client';
import type { Category, MenuItem, OrderView, RestaurantPublic, Zone } from '@tabliya/contracts';

export const itemInclude = {
  modifierGroups: { orderBy: { sort: 'asc' }, include: { modifiers: { orderBy: { sort: 'asc' } } } },
} satisfies Prisma.ItemInclude;
type ItemRow = Prisma.ItemGetPayload<{ include: typeof itemInclude }>;

export function itemView(i: ItemRow): MenuItem {
  return {
    id: i.id, categoryId: i.categoryId, stationId: i.stationId, nameAr: i.nameAr, nameEn: i.nameEn, descAr: i.descAr,
    descEn: i.descEn, price: i.price, imageId: i.imageId, tags: i.tags as MenuItem['tags'],
    course: i.course as MenuItem['course'], sort: i.sort, available: i.available, active: i.active,
    modifierGroups: i.modifierGroups.map((g) => ({
      id: g.id, nameAr: g.nameAr, nameEn: g.nameEn, minSelect: g.minSelect, maxSelect: g.maxSelect,
      modifiers: g.modifiers.map((m) => ({ id: m.id, nameAr: m.nameAr, nameEn: m.nameEn, price: m.price, available: m.available })),
    })),
  };
}

export const categoryView = (c: { id: string; nameAr: string; nameEn: string; sort: number; active: boolean }): Category => ({
  id: c.id, nameAr: c.nameAr, nameEn: c.nameEn, sort: c.sort, active: c.active,
});

export const restaurantView = (r: {
  id: string; slug: string; nameAr: string; nameEn: string; phone: string; serviceBps: number; vatBps: number;
}): RestaurantPublic => ({
  id: r.id, slug: r.slug, nameAr: r.nameAr, nameEn: r.nameEn, phone: r.phone, serviceBps: r.serviceBps, vatBps: r.vatBps,
});

export const zoneView = (z: {
  id: string; nameAr: string; nameEn: string; fee: number; minOrder: number; etaMin: number; active: boolean;
}): Zone => ({ id: z.id, nameAr: z.nameAr, nameEn: z.nameEn, fee: z.fee, minOrder: z.minOrder, etaMin: z.etaMin, active: z.active });

export const orderInclude = {
  items: { orderBy: { sort: 'asc' } },
  events: { orderBy: { at: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' } },
  session: { include: { table: true } },
  customer: true,
  zone: true,
  assignment: true,
  rating: true,
} satisfies Prisma.OrderInclude;
export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const iso = (d: Date | null) => d?.toISOString() ?? null;

export function orderView(o: OrderRow, names: { table?: string | null; driver?: string | null } = {}): OrderView {
  return {
    id: o.id, number: o.number, type: o.type as OrderView['type'], source: o.source as OrderView['source'],
    status: o.status as OrderView['status'], tableId: o.tableId, tableLabel: names.table ?? o.session?.table.label ?? null,
    sessionId: o.sessionId, sessionVerified: o.session?.verified ?? true,
    customerName: o.customer?.name ?? null, customerPhone: o.customer?.phone ?? null, address: o.address,
    zone: o.zone ? { id: o.zone.id, nameAr: o.zone.nameAr, nameEn: o.zone.nameEn } : null, note: o.note,
    subtotal: o.subtotal, discount: o.discount, discountReason: o.discountReason, service: o.service, vat: o.vat,
    deliveryFee: o.deliveryFee, total: o.total, paid: o.paid,
    items: o.items.map((i) => ({
      id: i.id, itemId: i.itemId, nameAr: i.nameAr, nameEn: i.nameEn, qty: i.qty, unitPrice: i.unitPrice,
      modifiersPrice: i.modifiersPrice, lineTotal: i.lineTotal,
      modifiers: i.modifiers as unknown as OrderView['items'][number]['modifiers'],
      note: i.note, status: i.status as OrderView['items'][number]['status'], stationId: i.stationId, guestName: i.guestName,
    })),
    payments: o.payments.map((p) => ({
      id: p.id, amount: p.amount, method: p.method as OrderView['payments'][number]['method'],
      kind: p.kind as 'PAYMENT' | 'REFUND', createdAt: p.createdAt.toISOString(), reason: p.reason,
    })),
    events: o.events.map((e) => ({
      from: e.from as OrderView['status'] | null, to: e.to as OrderView['status'], actorName: e.actorName,
      reason: e.reason, at: e.at.toISOString(),
    })),
    driverId: o.assignment?.driverId ?? null, driverName: names.driver ?? null,
    rejectReason: o.rejectReason, cancelReason: o.cancelReason, createdAt: o.createdAt.toISOString(),
    acceptedAt: iso(o.acceptedAt), readyAt: iso(o.readyAt), rated: !!o.rating,
  };
}
