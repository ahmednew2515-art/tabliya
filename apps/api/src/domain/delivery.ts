import { Injectable } from '@nestjs/common';
import { DriverSummary, uid } from '@tabliya/contracts';
import { audit } from '../core/audit';
import type { Staff } from '../core/auth';
import { conflict, forbidden, invalid } from '../core/errors';
import { Notify } from '../core/notify';
import { Db } from '../core/prisma';
import { Realtime } from '../core/realtime';
import { OrdersService, staffActor } from './orders';
import { PaymentsService } from './payments';
import { orderInclude } from './views';

@Injectable()
export class DeliveryService {
  constructor(
    private readonly db: Db, private readonly orders: OrdersService, private readonly payments: PaymentsService,
    private readonly notify: Notify, private readonly rt: Realtime,
  ) {}

  private drivers(rid: string) {
    return this.db.user.findMany({ where: { restaurantId: rid, active: true, role: { key: 'DRIVER' } } });
  }

  async summary(rid: string): Promise<DriverSummary[]> {
    const drivers = await this.drivers(rid);
    const [open, unsettled] = await Promise.all([
      this.db.deliveryAssignment.findMany({ where: { restaurantId: rid, deliveredAt: null } }),
      this.db.payment.findMany({ where: { restaurantId: rid, collectedById: { not: null }, settledAt: null } }),
    ]);
    return drivers.map((d) => {
      const mine = unsettled.filter((p) => p.collectedById === d.id);
      return {
        driverId: d.id, name: d.name, openOrders: open.filter((a) => a.driverId === d.id).length,
        unsettled: mine.reduce((s, p) => s + p.amount, 0), unsettledCount: mine.length,
      };
    });
  }

  /** A driver sees their own orders plus unassigned deliveries that they can take. */
  async mine(by: Staff) {
    const rows = await this.db.order.findMany({
      where: {
        restaurantId: by.rid, type: 'DELIVERY',
        OR: [
          { assignment: { driverId: by.userId }, status: { in: ['ACCEPTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY'] } },
          { assignment: { driverId: by.userId }, completedAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
          { assignment: null, status: { in: ['ACCEPTED', 'PREPARING', 'READY'] } },
        ],
      },
      include: orderInclude, orderBy: { createdAt: 'asc' },
    });
    const unsettled = await this.db.payment.aggregate({
      where: { restaurantId: by.rid, collectedById: by.userId, settledAt: null }, _sum: { amount: true },
    });
    return { orders: await this.orders.views(rows), unsettled: unsettled._sum.amount ?? 0 };
  }

  async assign(by: Staff, orderId: string, driverId: string) {
    const o = await this.orders.row(by.rid, orderId);
    if (o.type !== 'DELIVERY' || ['PAID', 'REJECTED', 'CANCELLED', 'DELIVERED', 'OUT_FOR_DELIVERY'].includes(o.status))
      throw conflict('not_assignable', 'الطلب ده مينفعش يتسند', 'This order cannot be assigned');
    if (!(await this.drivers(by.rid)).some((d) => d.id === driverId)) throw invalid('bad_driver', 'الدليفري مش موجود', 'Driver not found');
    await this.db.deliveryAssignment.upsert({
      where: { orderId }, update: { driverId, assignedAt: new Date() }, create: { restaurantId: by.rid, orderId, driverId },
    });
    await this.notify.send(by.rid, [`u:${driverId}`], 'order.assigned', { number: o.number });
    const view = await this.orders.view(by.rid, orderId);
    this.orders.emit(by.rid, view);
    return view;
  }

  private async guardDriver(by: Staff, orderId: string) {
    const o = await this.orders.row(by.rid, orderId);
    const manages = by.permissions.includes('delivery.manage');
    if (o.assignment && o.assignment.driverId !== by.userId && !manages) throw forbidden();
    return o;
  }

  async out(by: Staff, orderId: string) {
    const o = await this.guardDriver(by, orderId);
    if (!o.assignment) {
      if (by.roleKey !== 'DRIVER') throw conflict('no_driver', 'اختار الدليفري الأول', 'Assign a driver first');
      // Claim: the unique orderId makes a double claim fail.
      await this.db.deliveryAssignment.create({ data: { restaurantId: by.rid, orderId, driverId: by.userId } });
    }
    const view = await this.orders.transition(by.rid, orderId, 'OUT_FOR_DELIVERY', staffActor(by));
    await this.db.deliveryAssignment.update({ where: { orderId }, data: { outAt: new Date() } });
    return view;
  }

  /** Delivered means the driver collected whatever was still due, in cash. */
  async delivered(by: Staff, orderId: string) {
    const o = await this.guardDriver(by, orderId);
    const driverId = o.assignment?.driverId ?? by.userId;
    await this.orders.transition(by.rid, orderId, 'DELIVERED', staffActor(by));
    await this.db.tx(async (tx) => {
      await tx.deliveryAssignment.updateMany({ where: { orderId, restaurantId: by.rid }, data: { deliveredAt: new Date() } });
      const fresh = await this.orders.row(by.rid, orderId, tx);
      const due = fresh.total - fresh.paid;
      if (due > 0)
        await this.payments.record(
          tx, by.rid, orderId, { amount: due, method: 'CASH', idempotencyKey: `cod-${orderId}`, collectedById: driverId }, staffActor(by),
        );
    });
    return this.payments.done(by.rid, orderId);
  }

  /** End of day: the driver hands the cash to the cashier, into the open shift. */
  async settle(by: Staff, driverId: string) {
    const amount = await this.db.tx(async (tx) => {
      const shift = await this.payments.openShift(tx, by);
      const due = await tx.payment.findMany({ where: { restaurantId: by.rid, collectedById: driverId, settledAt: null } });
      if (!due.length) throw conflict('nothing_to_settle', 'مفيش فلوس تتسوى', 'Nothing to settle');
      const moved = await tx.payment.updateMany({
        where: { id: { in: due.map((p) => p.id) }, settledAt: null }, data: { settledAt: new Date(), shiftId: shift.id },
      });
      if (moved.count !== due.length) throw conflict('stale', 'اتسوى دلوقتي', 'Just settled');
      const total = due.reduce((s, p) => s + p.amount, 0);
      await audit(tx, by, 'delivery.settle', 'User', driverId, { amount: total, count: due.length, ref: uid(4) });
      return total;
    });
    this.rt.change(by.rid, 'shift', ['staff']);
    this.rt.change(by.rid, 'delivery', ['staff']);
    return { amount };
  }
}
