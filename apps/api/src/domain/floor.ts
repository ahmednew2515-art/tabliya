import { Injectable } from '@nestjs/common';
import { CallType, CallView, Cart, FloorTable, SessionView, TableJoin, computeBill, lineTotal, uid } from '@tabliya/contracts';
import { audit } from '../core/audit';
import { Guest, Staff, signToken } from '../core/auth';
import { AppError, conflict, notFound } from '../core/errors';
import { Notify } from '../core/notify';
import { Db } from '../core/prisma';
import { Realtime } from '../core/realtime';
import { MenuService } from './menu';
import { OrdersService } from './orders';
import { itemInclude, restaurantView } from './views';

const closed = () => new AppError(410, 'session_closed', 'القعدة اتقفلت، امسح الكود تاني', 'This table session is closed, scan again');

@Injectable()
export class FloorService {
  constructor(
    private readonly db: Db, private readonly orders: OrdersService, private readonly menu: MenuService,
    private readonly notify: Notify, private readonly rt: Realtime,
  ) {}

  private async tableByQr(qrToken: string) {
    const t = await this.db.table.findUnique({ where: { qrToken } });
    if (!t || !t.active) throw notFound('الكود ده مش شغال، اسأل الويتر', 'This QR code is no longer valid, ask your waiter');
    return t;
  }

  async peek(qrToken: string) {
    const t = await this.tableByQr(qrToken);
    const r = await this.db.restaurant.findUniqueOrThrow({ where: { id: t.restaurantId } });
    return { restaurant: restaurantView(r), tableLabel: t.label };
  }

  /** Everyone who scans the same table shares one open session and one cart. */
  async join(qrToken: string, input: { guestName?: string; guestId?: string }): Promise<TableJoin> {
    const t = await this.tableByQr(qrToken);
    const rid = t.restaurantId;
    const guestId = input.guestId && /^[a-f0-9]{16}$/.test(input.guestId) ? input.guestId : uid(8);
    const session = await this.db.tx(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${t.id}))`;
      let s = await tx.tableSession.findFirst({ where: { tableId: t.id, restaurantId: rid, status: 'OPEN' } });
      s ??= await tx.tableSession.create({ data: { restaurantId: rid, tableId: t.id, cart: { create: { restaurantId: rid } } } });
      if (!s.guests.includes(guestId) && s.guests.length < 40)
        s = await tx.tableSession.update({ where: { id: s.id }, data: { guests: { push: guestId } } });
      return s;
    });
    const guestName = input.guestName?.trim() || `ضيف ${Math.max(1, session.guests.indexOf(guestId) + 1)}`;
    const r = await this.db.restaurant.findUniqueOrThrow({ where: { id: rid } });
    this.rt.change(rid, 'floor', ['staff']);
    const token = signToken({ kind: 'guest', rid, sessionId: session.id, guestId, name: guestName }, '12h');
    return { token, guestId, guestName, sessionId: session.id, tableLabel: t.label, restaurant: restaurantView(r) };
  }

  private async openSession(g: Guest) {
    const s = await this.db.tableSession.findFirst({ where: { id: g.sessionId, restaurantId: g.rid }, include: { table: true, cart: true } });
    if (!s || s.status !== 'OPEN') throw closed();
    return s;
  }

  async session(g: Guest): Promise<SessionView> {
    const s = await this.db.tableSession.findFirst({ where: { id: g.sessionId, restaurantId: g.rid }, include: { table: true } });
    if (!s) throw notFound();
    const [orders, calls] = await Promise.all([
      this.orders.list(g.rid, { sessionId: s.id }),
      this.db.waiterCall.findMany({ where: { restaurantId: g.rid, sessionId: s.id, status: 'OPEN' } }),
    ]);
    const live = orders.filter((o) => o.status !== 'REJECTED' && o.status !== 'CANCELLED');
    const total = live.reduce((a, o) => a + o.total, 0);
    const paid = live.reduce((a, o) => a + o.paid, 0);
    return {
      id: s.id, status: s.status as 'OPEN' | 'CLOSED', tableLabel: s.table.label, orders, total, paid,
      remaining: Math.max(0, total - paid), openCalls: calls.map((c) => c.type as CallType),
    };
  }

  /** The open session of a table, creating a verified one for staff-taken orders. */
  async sessionFor(rid: string, tableId: string): Promise<string> {
    return this.db.tx(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tableId}))`;
      const t = await tx.table.findFirst({ where: { id: tableId, restaurantId: rid, active: true } });
      if (!t) throw notFound('الترابيزة مش موجودة', 'Table not found');
      const s = await tx.tableSession.findFirst({ where: { tableId, restaurantId: rid, status: 'OPEN' } });
      return s?.id ?? (await tx.tableSession.create({ data: { restaurantId: rid, tableId, cart: { create: { restaurantId: rid } } } })).id;
    });
  }

  // ---------- shared cart ----------

  async cart(g: Guest): Promise<Cart> {
    const [r, rows] = await Promise.all([
      this.db.restaurant.findUniqueOrThrow({ where: { id: g.rid } }),
      this.db.cartItem.findMany({ where: { restaurantId: g.rid, sessionId: g.sessionId }, orderBy: { createdAt: 'asc' } }),
    ]);
    const items = await this.db.item.findMany({ where: { restaurantId: g.rid, id: { in: rows.map((x) => x.itemId) } }, include: itemInclude });
    const lines = rows.flatMap((row) => {
      const item = items.find((i) => i.id === row.itemId);
      if (!item) return [];
      const mods = item.modifierGroups.flatMap((gr) => gr.modifiers).filter((m) => row.modifierIds.includes(m.id));
      const modifiersPrice = mods.reduce((s, m) => s + m.price, 0);
      return [{
        id: row.id, itemId: row.itemId, qty: row.qty, modifierIds: row.modifierIds, note: row.note, guestId: row.guestId,
        guestName: row.guestName, unitPrice: item.price, modifiersPrice,
        total: lineTotal({ unitPrice: item.price, modifiersPrice, qty: row.qty }), nameAr: item.nameAr, nameEn: item.nameEn,
        available: item.available && item.active,
      }];
    });
    const bill = computeBill({ lines, type: 'DINE_IN', settings: r });
    return { lines, subtotal: bill.subtotal, service: bill.service, vat: bill.vat, total: bill.total };
  }

  private cartChanged(g: Guest) {
    this.rt.change(g.rid, 'cart', [`s:${g.sessionId}`]);
  }

  async add(g: Guest, line: { itemId: string; qty: number; modifierIds: string[]; note?: string }) {
    const s = await this.openSession(g);
    await this.db.tx(async (tx) => {
      await this.menu.price(tx, g.rid, [line]);
      if ((await tx.cartItem.count({ where: { sessionId: s.id } })) >= 60)
        throw conflict('cart_full', 'السلة مليانة', 'The cart is full');
      const cart = s.cart ?? (await tx.cart.create({ data: { restaurantId: g.rid, sessionId: s.id } }));
      await tx.cartItem.create({
        data: {
          restaurantId: g.rid, cartId: cart.id, sessionId: s.id, itemId: line.itemId, qty: line.qty,
          modifierIds: line.modifierIds, note: line.note ?? '', guestId: g.guestId, guestName: g.name,
        },
      });
    });
    this.cartChanged(g);
    return this.cart(g);
  }

  async update(g: Guest, lineId: string, qty: number) {
    await this.openSession(g);
    const where = { id: lineId, restaurantId: g.rid, sessionId: g.sessionId };
    const r = qty === 0 ? await this.db.cartItem.deleteMany({ where }) : await this.db.cartItem.updateMany({ where, data: { qty } });
    if (!r.count) throw notFound('السطر ده اتشال', 'That line was removed');
    this.cartChanged(g);
    return this.cart(g);
  }

  async submit(g: Guest, input: { idempotencyKey: string; note?: string; couponCode?: string }) {
    const s = await this.db.tableSession.findFirst({ where: { id: g.sessionId, restaurantId: g.rid }, include: { table: true } });
    if (!s) throw closed();
    const rows = await this.db.cartItem.findMany({ where: { restaurantId: g.rid, sessionId: s.id }, orderBy: { createdAt: 'asc' } });
    const base = {
      rid: g.rid, type: 'DINE_IN' as const, source: 'QR' as const, idempotencyKey: input.idempotencyKey,
      actor: { id: null, name: g.name }, sessionId: s.id, tableId: s.tableId, note: input.note, couponCode: input.couponCode,
    };
    if (!rows.length) {
      // A retry after success finds an empty cart; give back the first order.
      const done = await this.db.order.findUnique({
        where: { restaurantId_idempotencyKey: { restaurantId: g.rid, idempotencyKey: input.idempotencyKey } },
      });
      if (done?.sessionId === s.id) return this.orders.view(g.rid, done.id);
      throw conflict('empty_cart', 'السلة فاضية', 'The cart is empty');
    }
    const { order } = await this.orders.create({
      ...base,
      lines: rows.map((r) => ({ itemId: r.itemId, qty: r.qty, modifierIds: r.modifierIds, note: r.note, guestName: r.guestName })),
      after: async (tx) => {
        const del = await tx.cartItem.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
        // Someone else at the table submitted these lines first.
        if (del.count !== rows.length) throw conflict('cart_changed', 'السلة اتغيرت، راجعها وابعت تاني', 'The cart changed, review and send again');
      },
    });
    this.cartChanged(g);
    return order;
  }

  // ---------- calls ----------

  async call(g: Guest, type: CallType) {
    const s = await this.openSession(g);
    const created = await this.db.tx(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${s.id}))`;
      if (await tx.waiterCall.findFirst({ where: { restaurantId: g.rid, sessionId: s.id, type, status: 'OPEN' } })) return false;
      await tx.waiterCall.create({ data: { restaurantId: g.rid, sessionId: s.id, tableId: s.tableId, type } });
      return true;
    });
    if (created) {
      const to = await this.orders.waiterFor(g.rid, s.tableId);
      if (type === 'BILL') to.push('cashier');
      await this.notify.send(g.rid, to, type === 'BILL' ? 'call.bill' : 'call.waiter', { table: s.table.label });
      this.rt.change(g.rid, 'calls', ['staff', `s:${s.id}`]);
      this.rt.change(g.rid, 'floor', ['staff']);
    }
    return { ok: true };
  }

  async calls(rid: string): Promise<CallView[]> {
    const rows = await this.db.waiterCall.findMany({
      where: { restaurantId: rid, status: 'OPEN' }, include: { session: { include: { table: true } } }, orderBy: { createdAt: 'asc' },
    });
    return rows.map((c) => ({
      id: c.id, type: c.type as CallType, tableId: c.session.tableId, tableLabel: c.session.table.label,
      createdAt: c.createdAt.toISOString(), waiterId: c.session.table.waiterId,
    }));
  }

  async answer(by: Staff, callId: string) {
    const c = await this.db.waiterCall.findFirst({ where: { id: callId, restaurantId: by.rid } });
    if (!c) throw notFound();
    await this.db.waiterCall.updateMany({ where: { id: callId, status: 'OPEN' }, data: { status: 'DONE', handledById: by.userId, handledAt: new Date() } });
    this.rt.change(by.rid, 'calls', ['staff', `s:${c.sessionId}`]);
    this.rt.change(by.rid, 'floor', ['staff']);
    return { ok: true };
  }

  // ---------- floor map ----------

  async floor(by: Staff): Promise<FloorTable[]> {
    const rid = by.rid;
    const [tables, sessions, staff] = await Promise.all([
      this.db.table.findMany({ where: { restaurantId: rid, active: true } }),
      this.db.tableSession.findMany({
        where: { restaurantId: rid, status: 'OPEN' },
        include: { orders: true, calls: { where: { status: 'OPEN' } } },
      }),
      this.db.user.findMany({ where: { restaurantId: rid }, select: { id: true, name: true } }),
    ]);
    const collator = new Intl.Collator('en', { numeric: true });
    return tables
      .sort((a, b) => collator.compare(a.label, b.label))
      .map((t) => {
        const s = sessions.find((x) => x.tableId === t.id);
        const live = s?.orders.filter((o) => o.status !== 'REJECTED' && o.status !== 'CANCELLED') ?? [];
        const used = s && (live.length > 0 || s.calls.length > 0 || s.guests.length > 0);
        return {
          id: t.id, label: t.label, seats: t.seats, area: t.area, waiterId: t.waiterId, active: t.active,
          waiterName: staff.find((u) => u.id === t.waiterId)?.name ?? null,
          session: used
            ? {
                id: s.id, openedAt: s.openedAt.toISOString(), verified: s.verified, guests: s.guests.length,
                total: live.reduce((a, o) => a + o.total, 0), paid: live.reduce((a, o) => a + o.paid, 0),
                orders: live.map((o) => ({ id: o.id, number: o.number, status: o.status as never })),
                billRequested: s.calls.some((c) => c.type === 'BILL'),
              }
            : null,
        };
      });
  }

  /** Move a party to another table. If that table is busy the two bills are merged. */
  async move(by: Staff, sessionId: string, toTableId: string) {
    const rid = by.rid;
    const target = await this.db.tx(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${toTableId}))`;
      const s = await tx.tableSession.findFirst({ where: { id: sessionId, restaurantId: rid, status: 'OPEN' } });
      const to = await tx.table.findFirst({ where: { id: toTableId, restaurantId: rid, active: true } });
      if (!s || !to) throw notFound();
      if (s.tableId === to.id) throw conflict('same_table', 'دي نفس الترابيزة', 'That is the same table');
      const other = await tx.tableSession.findFirst({ where: { tableId: to.id, restaurantId: rid, status: 'OPEN' } });
      if (!other) {
        await tx.tableSession.update({ where: { id: s.id }, data: { tableId: to.id } });
        await tx.order.updateMany({ where: { restaurantId: rid, sessionId: s.id }, data: { tableId: to.id } });
        await tx.waiterCall.updateMany({ where: { restaurantId: rid, sessionId: s.id }, data: { tableId: to.id } });
      } else {
        await tx.order.updateMany({ where: { restaurantId: rid, sessionId: s.id }, data: { sessionId: other.id, tableId: to.id } });
        await tx.waiterCall.updateMany({ where: { restaurantId: rid, sessionId: s.id }, data: { sessionId: other.id, tableId: to.id } });
        const cart =
          (await tx.cart.findUnique({ where: { sessionId: other.id } })) ??
          (await tx.cart.create({ data: { restaurantId: rid, sessionId: other.id } }));
        await tx.cartItem.updateMany({ where: { restaurantId: rid, sessionId: s.id }, data: { sessionId: other.id, cartId: cart.id } });
        await tx.tableSession.update({
          where: { id: other.id }, data: { verified: other.verified || s.verified, guests: [...new Set([...other.guests, ...s.guests])] },
        });
        await tx.tableSession.update({ where: { id: s.id }, data: { status: 'CLOSED', closedAt: new Date(), mergedIntoId: other.id } });
      }
      await audit(tx, by, other ? 'table.merge' : 'table.move', 'TableSession', s.id, { to: to.label });
      return other?.id ?? s.id;
    });
    // Guests of a merged session must rejoin, so tell both rooms.
    this.rt.change(rid, 'floor', ['staff', `s:${sessionId}`, `s:${target}`]);
    this.rt.change(rid, 'orders', ['staff', `s:${sessionId}`, `s:${target}`]);
    return { sessionId: target };
  }

  async close(by: Staff, sessionId: string) {
    await this.db.tx(async (tx) => {
      const s = await tx.tableSession.findFirst({ where: { id: sessionId, restaurantId: by.rid, status: 'OPEN' }, include: { orders: true } });
      if (!s) throw notFound();
      if (s.orders.some((o) => !['PAID', 'REJECTED', 'CANCELLED'].includes(o.status)))
        throw conflict('unpaid', 'فيه طلبات لسه ما اتحاسبتش', 'There are unpaid orders on this table');
      await this.orders.closeSession(tx, by.rid, s.id);
      await audit(tx, by, 'table.close', 'TableSession', s.id);
    });
    this.rt.change(by.rid, 'floor', ['staff', `s:${sessionId}`]);
    return { ok: true };
  }
}
