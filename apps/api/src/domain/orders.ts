import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  Discount, LineInput, OrderSource, OrderStatus, OrderType, OrderView, assertTransition, computeBill, lineTotal,
} from '@tabliya/contracts';
import { audit } from '../core/audit';
import type { Staff } from '../core/auth';
import { AppError, conflict, invalid, notFound } from '../core/errors';
import { Notify } from '../core/notify';
import { Db, Tx, isUniqueViolation } from '../core/prisma';
import { Realtime } from '../core/realtime';
import { InventoryService } from './inventory';
import { MenuService } from './menu';
import { OrderRow, orderInclude, orderView } from './views';

export interface Actor { id: string | null; name: string; staff?: Staff }
export const systemActor: Actor = { id: null, name: 'النظام' };
export const staffActor = (s: Staff): Actor => ({ id: s.userId, name: s.name, staff: s });

export interface NewOrder {
  rid: string; type: OrderType; source: OrderSource; idempotencyKey: string; actor: Actor;
  lines: Array<LineInput & { guestName?: string }>;
  tableId?: string | null; sessionId?: string | null; zoneId?: string | null; address?: string | null;
  customer?: { name: string; phone: string; address?: string };
  note?: string; couponCode?: string;
  /** Runs in the creating transaction (e.g. emptying the shared cart). */
  after?: (tx: Tx) => Promise<void>;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly db: Db,
    private readonly menu: MenuService,
    private readonly inventory: InventoryService,
    private readonly notify: Notify,
    private readonly rt: Realtime,
  ) {}

  // ---------- reading ----------

  async views(rows: OrderRow[]): Promise<OrderView[]> {
    const tableIds = rows.map((r) => r.tableId).filter((x): x is string => !!x);
    const driverIds = rows.map((r) => r.assignment?.driverId).filter((x): x is string => !!x);
    const [tables, drivers] = await Promise.all([
      tableIds.length ? this.db.table.findMany({ where: { id: { in: tableIds } } }) : [],
      driverIds.length ? this.db.user.findMany({ where: { id: { in: driverIds } }, select: { id: true, name: true } }) : [],
    ]);
    return rows.map((r) =>
      orderView(r, {
        table: tables.find((t) => t.id === r.tableId && t.restaurantId === r.restaurantId)?.label,
        driver: drivers.find((d) => d.id === r.assignment?.driverId)?.name,
      }),
    );
  }

  async row(rid: string, id: string, tx: Tx = this.db): Promise<OrderRow> {
    const o = await tx.order.findFirst({ where: { id, restaurantId: rid }, include: orderInclude });
    if (!o) throw notFound('الطلب مش موجود', 'Order not found');
    return o;
  }

  async view(rid: string, id: string): Promise<OrderView> {
    return (await this.views([await this.row(rid, id)]))[0]!;
  }

  async list(rid: string, where: Prisma.OrderWhereInput, take = 200) {
    const rows = await this.db.order.findMany({
      where: { ...where, restaurantId: rid }, include: orderInclude, orderBy: { createdAt: 'desc' }, take,
    });
    return this.views(rows);
  }

  // ---------- creating ----------

  async quote(rid: string, input: { type: OrderType; lines: LineInput[]; zoneId?: string; couponCode?: string }) {
    return this.db.tx(async (tx) => {
      const r = await tx.restaurant.findUniqueOrThrow({ where: { id: rid } });
      const lines = await this.menu.price(tx, rid, input.lines);
      const zone = input.zoneId ? await this.zone(tx, rid, input.zoneId) : null;
      const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0);
      const coupon = await this.pickCoupon(tx, rid, subtotal, input.couponCode);
      return computeBill({ lines, type: input.type, settings: r, discount: coupon?.discount, deliveryFee: zone?.fee });
    });
  }

  private async zone(tx: Tx, rid: string, zoneId: string) {
    const zone = await tx.deliveryZone.findFirst({ where: { id: zoneId, restaurantId: rid, active: true } });
    if (!zone) throw invalid('bad_zone', 'منطقة التوصيل مش متاحة', 'Delivery zone is not available');
    return zone;
  }

  private async pickCoupon(tx: Tx, rid: string, subtotal: number, code?: string) {
    const now = new Date();
    const usable = (c: { active: boolean; endsAt: Date | null; minSubtotal: number; maxUses: number | null; usedCount: number }) =>
      c.active && (!c.endsAt || c.endsAt > now) && subtotal >= c.minSubtotal && (c.maxUses === null || c.usedCount < c.maxUses);
    const asDiscount = (c: { type: string; value: number }): Discount => ({ type: c.type as Discount['type'], value: c.value });
    if (code) {
      const c = await tx.coupon.findUnique({ where: { restaurantId_code: { restaurantId: rid, code: code.toUpperCase() } } });
      if (!c || !usable(c)) throw invalid('bad_coupon', 'الكوبون مش صالح للطلب ده', 'This coupon cannot be used on this order');
      return { id: c.id, label: c.code, discount: asDiscount(c) };
    }
    // No code: apply the best running offer.
    const offers = (await tx.coupon.findMany({ where: { restaurantId: rid, autoApply: true, active: true } })).filter(usable);
    const worth = (c: (typeof offers)[number]) => (c.type === 'PERCENT' ? (subtotal * c.value) / 10_000 : c.value);
    const best = offers.sort((a, b) => worth(b) - worth(a))[0];
    return best ? { id: best.id, label: best.nameAr, discount: asDiscount(best) } : null;
  }

  private findByKey(rid: string, key: string) {
    return this.db.order.findUnique({
      where: { restaurantId_idempotencyKey: { restaurantId: rid, idempotencyKey: key } }, include: orderInclude,
    });
  }

  /** Creates once per (restaurant, idempotencyKey); a retry returns the first result. */
  async create(n: NewOrder): Promise<{ order: OrderView; created: boolean }> {
    const replay = async (o: OrderRow) => {
      const sameOwner =
        (!n.sessionId || o.sessionId === n.sessionId) && (!n.customer || o.contactPhone === n.customer.phone) && o.source === n.source;
      if (!sameOwner) throw conflict('duplicate', 'الطلب ده اتبعت قبل كده', 'This request key was already used');
      return { order: (await this.views([o]))[0]!, created: false };
    };
    const existing = await this.findByKey(n.rid, n.idempotencyKey);
    if (existing) return replay(existing);

    let id: string;
    let autoAccept = false;
    try {
      id = await this.db.tx(async (tx) => {
        // The row lock on the restaurant serialises numbering and concurrent submits.
        const r = await tx.restaurant.update({ where: { id: n.rid }, data: { orderSeq: { increment: 1 } } });
        const lines = await this.menu.price(tx, n.rid, n.lines);
        const branch = await tx.branch.findFirstOrThrow({ where: { restaurantId: n.rid }, orderBy: { id: 'asc' } });
        const zone = n.type === 'DELIVERY' ? await this.zone(tx, n.rid, n.zoneId ?? '') : null;
        const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0);
        if (zone && subtotal < zone.minOrder)
          throw invalid('below_min', `أقل طلب للمنطقة دي ${zone.minOrder / 100} ج`, `Minimum order for this zone is EGP ${zone.minOrder / 100}`);
        const coupon = await this.pickCoupon(tx, n.rid, subtotal, n.couponCode);
        if (coupon) await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
        const bill = computeBill({ lines, type: n.type, settings: r, discount: coupon?.discount, deliveryFee: zone?.fee });

        let session = null;
        if (n.sessionId) {
          session = await tx.tableSession.findFirst({ where: { id: n.sessionId, restaurantId: n.rid, status: 'OPEN' } });
          if (!session) throw new AppError(410, 'session_closed', 'القعدة اتقفلت، امسح الكود تاني', 'This table session is closed, scan again');
          if (!n.actor.staff && !session.verified) {
            const pending = await tx.order.count({ where: { sessionId: session.id, status: 'PENDING' } });
            if (pending >= 2) throw conflict('wait_approval', 'استنى الكاشير يقبل طلبك الأول', 'Wait for the cashier to accept your first order');
          }
        }
        const customer = n.customer
          ? await tx.customer.upsert({
              where: { restaurantId_phone: { restaurantId: n.rid, phone: n.customer.phone } },
              // Only staff may rewrite a stored customer; a public request cannot.
              update: n.actor.staff ? { name: n.customer.name, address: n.customer.address ?? undefined } : {},
              create: { restaurantId: n.rid, phone: n.customer.phone, name: n.customer.name, address: n.customer.address ?? '' },
            })
          : null;

        const order = await tx.order.create({
          data: {
            restaurantId: n.rid, branchId: branch.id, number: r.orderSeq, type: n.type, source: n.source,
            tableId: n.tableId, sessionId: session?.id, customerId: customer?.id, contactName: n.customer?.name, contactPhone: n.customer?.phone, zoneId: zone?.id,
            address: n.type === 'DELIVERY' ? (n.address ?? n.customer?.address) : null, note: n.note ?? '',
            idempotencyKey: n.idempotencyKey, createdById: n.actor.id,
            serviceBps: r.serviceBps, vatBps: r.vatBps, couponId: coupon?.id,
            discountType: coupon?.discount.type, discountValue: coupon?.discount.value, discountReason: coupon?.label,
            ...bill,
            items: {
              create: lines.map((l, sort) => ({
                restaurantId: n.rid, itemId: l.itemId, stationId: l.stationId, nameAr: l.nameAr, nameEn: l.nameEn, qty: l.qty,
                unitPrice: l.unitPrice, modifiersPrice: l.modifiersPrice, lineTotal: lineTotal(l), modifiers: l.modifiers,
                note: l.note, guestName: l.guestName, sort,
              })),
            },
            events: { create: { restaurantId: n.rid, to: 'PENDING', actorId: n.actor.id, actorName: n.actor.name } },
          },
        });
        autoAccept = !!n.actor.staff || (!!session?.verified && r.autoAcceptVerified);
        await n.after?.(tx);
        return order.id;
      });
    } catch (e) {
      if (isUniqueViolation(e)) {
        const o = await this.findByKey(n.rid, n.idempotencyKey);
        if (o) return replay(o);
      }
      throw e;
    }

    if (autoAccept) await this.transition(n.rid, id, 'ACCEPTED', n.actor.staff ? n.actor : systemActor);
    else await this.announceNew(n.rid, id);
    const order = await this.view(n.rid, id);
    this.emit(n.rid, order);
    return { order, created: true };
  }

  private async announceNew(rid: string, id: string) {
    const o = await this.view(rid, id);
    const count = o.items.reduce((s, i) => s + i.qty, 0);
    if (o.type === 'DELIVERY')
      await this.notify.send(rid, ['cashier', 'managers'], 'order.newDelivery', {
        zoneAr: o.zone?.nameAr ?? '', zoneEn: o.zone?.nameEn ?? '', total: o.total, number: o.number,
      });
    else
      await this.notify.send(rid, ['cashier'], 'order.new', {
        table: o.tableLabel ?? '', type: o.type, count, total: o.total, number: o.number,
      });
  }

  /** Who should refresh when this order changes. */
  audiences(o: Pick<OrderView, 'id' | 'sessionId' | 'driverId'>) {
    return ['staff', `o:${o.id}`, o.sessionId ? `s:${o.sessionId}` : null];
  }
  emit(rid: string, o: OrderView) {
    this.rt.change(rid, 'orders', this.audiences(o), o.id);
    this.rt.change(rid, 'floor', ['staff']);
  }

  // ---------- state changes ----------

  /**
   * The only way an order changes status. The update is conditional on the previous status,
   * so two people acting at once cannot both succeed.
   */
  async transition(rid: string, id: string, to: OrderStatus, actor: Actor, reason?: string): Promise<OrderView> {
    let low: string[] = [];
    await this.db.tx(async (tx) => {
      const o = await this.row(rid, id, tx);
      const from = o.status as OrderStatus;
      assertTransition(from, to, o.type as OrderType);
      if ((to === 'CANCELLED' || to === 'REJECTED') && o.paid > 0)
        throw conflict('paid_order', 'الطلب مدفوع، اعمل مرتجع الأول', 'Refund the payment first');
      const now = new Date();
      const moved = await tx.order.updateMany({
        where: { id, restaurantId: rid, status: from },
        data: {
          status: to,
          ...(to === 'ACCEPTED' && { acceptedAt: now }),
          ...(to === 'READY' && { readyAt: now }),
          ...((to === 'SERVED' || to === 'DELIVERED') && { completedAt: now }),
          ...(to === 'REJECTED' && { rejectReason: reason }),
          ...(to === 'CANCELLED' && { cancelReason: reason }),
        },
      });
      if (!moved.count) throw conflict('stale', 'الطلب اتغير دلوقتي، حدّث الشاشة', 'The order just changed, refresh');
      await tx.orderEvent.create({
        data: { restaurantId: rid, orderId: id, from, to, actorId: actor.id, actorName: actor.name, reason },
      });

      if (to === 'ACCEPTED') {
        if (o.sessionId) await tx.tableSession.update({ where: { id: o.sessionId }, data: { verified: true } });
        low = await this.inventory.consume(tx, rid, id);
      }
      if (to === 'READY') await tx.orderItem.updateMany({ where: { orderId: id, restaurantId: rid }, data: { status: 'READY' } });
      if (to === 'CANCELLED') {
        if (from === 'ACCEPTED') await this.inventory.restock(tx, rid, id);
        else await this.inventory.markWasted(tx, rid, id);
        if (o.assignment) await tx.deliveryAssignment.delete({ where: { orderId: id } });
      }
      if ((to === 'CANCELLED' || to === 'REJECTED') && o.couponId)
        await tx.coupon.updateMany({ where: { id: o.couponId, restaurantId: rid, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } });
      if ((to === 'CANCELLED' || to === 'REJECTED') && actor.staff)
        await audit(tx, actor.staff, to === 'CANCELLED' ? 'order.cancel' : 'order.reject', 'Order', id, {
          number: o.number, reason: reason ?? '', total: o.total, wasStatus: from,
        });
      if ((to === 'SERVED' || to === 'DELIVERED') && o.paid >= o.total) await this.settleAsPaid(tx, rid, id, to, actor);
      if (to === 'CANCELLED' || to === 'REJECTED' || to === 'SERVED' || to === 'PAID') await this.closeSessionIfDone(tx, rid, o.sessionId);
    });

    const view = await this.view(rid, id);
    await this.announce(rid, view, to, reason);
    await this.inventory.alertLow(rid, low);
    this.emit(rid, view);
    return view;
  }

  /** SERVED/DELIVERED + fully paid => PAID. */
  async settleAsPaid(tx: Tx, rid: string, id: string, from: 'SERVED' | 'DELIVERED', actor: Actor) {
    const moved = await tx.order.updateMany({ where: { id, restaurantId: rid, status: from }, data: { status: 'PAID' } });
    if (!moved.count) return;
    await tx.orderEvent.create({ data: { restaurantId: rid, orderId: id, from, to: 'PAID', actorId: actor.id, actorName: actor.name } });
    const o = await tx.order.findUniqueOrThrow({ where: { id } });
    await this.closeSessionIfDone(tx, rid, o.sessionId);
  }

  /** A table is freed once every order is finished and at least one was paid, or nothing is left. */
  async closeSessionIfDone(tx: Tx, rid: string, sessionId: string | null) {
    if (!sessionId) return;
    const orders = await tx.order.findMany({ where: { restaurantId: rid, sessionId }, select: { status: true } });
    const done = orders.every((o) => ['PAID', 'REJECTED', 'CANCELLED'].includes(o.status));
    if (!done || !orders.some((o) => o.status === 'PAID')) return;
    await this.closeSession(tx, rid, sessionId);
  }

  async closeSession(tx: Tx, rid: string, sessionId: string) {
    await tx.tableSession.updateMany({ where: { id: sessionId, restaurantId: rid }, data: { status: 'CLOSED', closedAt: new Date() } });
    await tx.cartItem.deleteMany({ where: { restaurantId: rid, sessionId } });
    await tx.waiterCall.updateMany({ where: { restaurantId: rid, sessionId, status: 'OPEN' }, data: { status: 'DONE', handledAt: new Date() } });
  }

  private async announce(rid: string, o: OrderView, to: OrderStatus, reason?: string) {
    const customer = [o.sessionId ? `s:${o.sessionId}` : null, `o:${o.id}`];
    const base = { number: o.number, table: o.tableLabel ?? '', type: o.type };
    if (to === 'ACCEPTED') {
      await this.notify.send(rid, customer, 'order.accepted', base);
      await this.notify.send(rid, ['kitchen'], 'order.kitchen', base);
    } else if (to === 'REJECTED') {
      await this.notify.send(rid, customer, 'order.rejected', { ...base, reason: reason ?? '' });
    } else if (to === 'CANCELLED') {
      await this.notify.send(rid, [...customer, 'cashier', 'kitchen'], 'order.cancelled', { ...base, reason: reason ?? '' });
    } else if (to === 'READY') {
      await this.notify.send(rid, customer, 'order.ready', base);
      const staff = o.type === 'DELIVERY' ? [o.driverId ? `u:${o.driverId}` : 'drivers', 'cashier'] : await this.waiterFor(rid, o.tableId);
      await this.notify.send(rid, o.type === 'TAKEAWAY' ? ['cashier'] : staff, 'order.readyStaff', base);
    } else if (to === 'OUT_FOR_DELIVERY') {
      await this.notify.send(rid, customer, 'order.out', base);
    }
    if (to === 'CANCELLED' || to === 'REJECTED') await this.checkCancelSpike(rid);
  }

  /** The table's assigned waiter, or everyone on the floor. */
  async waiterFor(rid: string, tableId: string | null): Promise<string[]> {
    if (!tableId) return ['floor'];
    const t = await this.db.table.findFirst({ where: { id: tableId, restaurantId: rid } });
    if (!t?.waiterId) return ['floor'];
    const w = await this.db.user.findFirst({ where: { id: t.waiterId, restaurantId: rid, active: true } });
    return w ? [`u:${w.id}`] : ['floor'];
  }

  private async checkCancelSpike(rid: string) {
    const r = await this.db.restaurant.findUniqueOrThrow({ where: { id: rid } });
    const count = await this.db.orderEvent.count({
      where: { restaurantId: rid, to: { in: ['CANCELLED', 'REJECTED'] }, at: { gte: new Date(Date.now() - 24 * 3600_000) } },
    });
    if (count === r.cancelAlertCount) await this.notify.send(rid, ['managers'], 'cancel.spike', { count });
  }

  /** Kitchen progress, optionally for one station only. */
  async kitchen(by: Staff, id: string, to: 'PREPARING' | 'READY', stationId?: string): Promise<OrderView> {
    const rid = by.rid;
    let o = await this.row(rid, id);
    if (o.status !== 'ACCEPTED' && o.status !== 'PREPARING')
      throw conflict('invalid_transition', 'الطلب مش في المطبخ', 'The order is not in the kitchen');
    if (o.status === 'ACCEPTED') await this.transition(rid, id, 'PREPARING', staffActor(by));
    await this.db.orderItem.updateMany({
      where: { orderId: id, restaurantId: rid, ...(stationId && { stationId }), ...(to === 'PREPARING' && { status: 'QUEUED' }) },
      data: { status: to },
    });
    o = await this.row(rid, id);
    if (to === 'READY' && o.items.every((i) => i.status === 'READY') && o.status === 'PREPARING')
      return this.transition(rid, id, 'READY', staffActor(by));
    const view = await this.view(rid, id);
    this.emit(rid, view);
    return view;
  }

  async discount(by: Staff, id: string, d: Discount & { reason: string }): Promise<OrderView> {
    await this.db.tx(async (tx) => {
      const o = await this.row(by.rid, id, tx);
      if (['PAID', 'REJECTED', 'CANCELLED'].includes(o.status)) throw conflict('closed_order', 'الطلب مقفول', 'The order is closed');
      const bill = computeBill({
        lines: o.items.map((i) => ({ unitPrice: i.unitPrice, modifiersPrice: i.modifiersPrice, qty: i.qty })),
        type: o.type as OrderType, settings: o, discount: d, deliveryFee: o.deliveryFee,
      });
      if (bill.total < o.paid) throw invalid('paid_more', 'المدفوع أكبر من الإجمالي بعد الخصم', 'Already paid more than the new total');
      const moved = await tx.order.updateMany({
        where: { id, paid: o.paid, status: o.status },
        data: { ...bill, discountType: d.type, discountValue: d.value, discountReason: d.reason },
      });
      if (!moved.count) throw conflict('stale', 'الطلب اتغير دلوقتي، حدّث الشاشة', 'The order just changed, refresh');
      await audit(tx, by, 'order.discount', 'Order', id, { number: o.number, reason: d.reason, amount: bill.discount, total: bill.total });
      if ((o.status === 'SERVED' || o.status === 'DELIVERED') && o.paid >= bill.total)
        await this.settleAsPaid(tx, by.rid, id, o.status, staffActor(by));
    });
    const view = await this.view(by.rid, id);
    this.emit(by.rid, view);
    return view;
  }
}
