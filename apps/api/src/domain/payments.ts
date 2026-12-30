import { Injectable } from '@nestjs/common';
import type { PaymentMethod, ShiftView, OrderView } from '@tabliya/contracts';
import { audit } from '../core/audit';
import type { Staff } from '../core/auth';
import { conflict, invalid, notFound } from '../core/errors';
import { Db, Tx } from '../core/prisma';
import { Realtime } from '../core/realtime';
import { Actor, OrdersService, staffActor } from './orders';

const PAYABLE = ['ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'OUT_FOR_DELIVERY', 'DELIVERED'];

@Injectable()
export class PaymentsService {
  constructor(private readonly db: Db, private readonly orders: OrdersService, private readonly rt: Realtime) {}

  async openShift(tx: Tx, by: Staff) {
    const shift = await tx.shift.findFirst({ where: { restaurantId: by.rid, userId: by.userId, closedAt: null } });
    if (!shift) throw conflict('no_shift', 'افتح وردية الأول', 'Open a shift first');
    return shift;
  }

  /** Records money against an order. Amount can never exceed what is still owed. */
  async record(
    tx: Tx, rid: string, orderId: string,
    p: { amount: number; method: PaymentMethod; idempotencyKey: string; shiftId?: string; createdById?: string; collectedById?: string },
    actor: Actor,
  ) {
    const dup = await tx.payment.findUnique({ where: { restaurantId_idempotencyKey: { restaurantId: rid, idempotencyKey: p.idempotencyKey } } });
    if (dup) {
      if (dup.orderId !== orderId) throw conflict('duplicate', 'العملية دي اتسجلت قبل كده', 'This request key was already used');
      return;
    }
    const o = await this.orders.row(rid, orderId, tx);
    if (!PAYABLE.includes(o.status)) throw conflict('not_payable', 'الطلب ده مينفعش يتدفع دلوقتي', 'This order cannot be paid now');
    if (p.amount > o.total - o.paid) throw invalid('over_payment', 'المبلغ أكبر من المطلوب', 'Amount is more than what is due');
    const moved = await tx.order.updateMany({ where: { id: orderId, paid: o.paid, status: o.status }, data: { paid: o.paid + p.amount } });
    if (!moved.count) throw conflict('stale', 'الطلب اتغير دلوقتي، حدّث الشاشة', 'The order just changed, refresh');
    await tx.payment.create({ data: { restaurantId: rid, orderId, ...p } });
    if (o.paid + p.amount >= o.total && (o.status === 'SERVED' || o.status === 'DELIVERED'))
      await this.orders.settleAsPaid(tx, rid, orderId, o.status, actor);
  }

  async pay(by: Staff, orderId: string, input: { amount: number; method: PaymentMethod; idempotencyKey: string }): Promise<OrderView> {
    await this.db.tx(async (tx) => {
      const shift = await this.openShift(tx, by);
      await this.record(tx, by.rid, orderId, { ...input, shiftId: shift.id, createdById: by.userId }, staffActor(by));
    });
    return this.done(by.rid, orderId);
  }

  async done(rid: string, orderId: string) {
    const view = await this.orders.view(rid, orderId);
    this.orders.emit(rid, view);
    this.rt.change(rid, 'shift', ['staff']);
    return view;
  }

  async refund(by: Staff, orderId: string, input: { amount: number; method: PaymentMethod; reason: string }): Promise<OrderView> {
    await this.db.tx(async (tx) => {
      const shift = await this.openShift(tx, by);
      const o = await this.orders.row(by.rid, orderId, tx);
      if (input.amount > o.paid) throw invalid('over_refund', 'المرتجع أكبر من المدفوع', 'Refund is more than what was paid');
      const moved = await tx.order.updateMany({ where: { id: orderId, paid: o.paid }, data: { paid: o.paid - input.amount } });
      if (!moved.count) throw conflict('stale', 'الطلب اتغير دلوقتي، حدّث الشاشة', 'The order just changed, refresh');
      await tx.payment.create({
        data: { restaurantId: by.rid, orderId, kind: 'REFUND', ...input, shiftId: shift.id, createdById: by.userId },
      });
      await audit(tx, by, 'order.refund', 'Order', orderId, { number: o.number, amount: input.amount, reason: input.reason });
    });
    return this.done(by.rid, orderId);
  }

  // ---------- shifts ----------

  async shiftView(rid: string, id: string): Promise<ShiftView> {
    const s = await this.db.shift.findFirst({ where: { id, restaurantId: rid } });
    if (!s) throw notFound();
    const payments = await this.db.payment.findMany({ where: { restaurantId: rid, shiftId: id } });
    const totals: Record<PaymentMethod, number> = { CASH: 0, CARD: 0, WALLET: 0, ONLINE_DEMO: 0 };
    let refunds = 0;
    for (const p of payments) {
      const sign = p.kind === 'REFUND' ? -1 : 1;
      totals[p.method as PaymentMethod] += sign * p.amount;
      if (p.kind === 'REFUND') refunds += p.amount;
    }
    const expectedCash = s.closedAt ? (s.expectedCash ?? 0) : s.openingCash + totals.CASH;
    return {
      id: s.id, userName: s.userName, openedAt: s.openedAt.toISOString(), closedAt: s.closedAt?.toISOString() ?? null,
      openingCash: s.openingCash, countedCash: s.countedCash, expectedCash,
      difference: s.countedCash === null ? null : s.countedCash - expectedCash, totals, refunds,
    };
  }

  async current(by: Staff): Promise<ShiftView | null> {
    const s = await this.db.shift.findFirst({ where: { restaurantId: by.rid, userId: by.userId, closedAt: null } });
    return s ? this.shiftView(by.rid, s.id) : null;
  }

  async open(by: Staff, openingCash: number) {
    const id = await this.db.tx(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${by.userId}))`;
      if (await tx.shift.findFirst({ where: { restaurantId: by.rid, userId: by.userId, closedAt: null } }))
        throw conflict('shift_open', 'عندك وردية مفتوحة', 'You already have an open shift');
      const s = await tx.shift.create({
        data: { restaurantId: by.rid, branchId: by.branchId, userId: by.userId, userName: by.name, openingCash },
      });
      await audit(tx, by, 'shift.open', 'Shift', s.id, { openingCash });
      return s.id;
    });
    return this.shiftView(by.rid, id);
  }

  async close(by: Staff, countedCash: number, note = '') {
    const id = await this.db.tx(async (tx) => {
      const s = await this.openShift(tx, by);
      const cash = await tx.payment.groupBy({
        by: ['kind'], where: { restaurantId: by.rid, shiftId: s.id, method: 'CASH' }, _sum: { amount: true },
      });
      const sum = (kind: string) => cash.find((c) => c.kind === kind)?._sum.amount ?? 0;
      const expectedCash = s.openingCash + sum('PAYMENT') - sum('REFUND');
      await tx.shift.update({ where: { id: s.id }, data: { closedAt: new Date(), countedCash, expectedCash, note } });
      await audit(tx, by, 'shift.close', 'Shift', s.id, { countedCash, expectedCash, difference: countedCash - expectedCash });
      return s.id;
    });
    return this.shiftView(by.rid, id);
  }

  async recent(rid: string) {
    const rows = await this.db.shift.findMany({ where: { restaurantId: rid }, orderBy: { openedAt: 'desc' }, take: 30 });
    return Promise.all(rows.map((r) => this.shiftView(rid, r.id)));
  }
}
