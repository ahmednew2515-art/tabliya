import { Injectable } from '@nestjs/common';
import type { OrderType, PaymentMethod, Report } from '@tabliya/contracts';
import { Db } from '../core/prisma';

const ZONE = 'Africa/Cairo';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' });
export const cairoDay = (d: Date) => dayFmt.format(d);

/** UTC instant of 00:00 Cairo time on the given day (handles DST). */
export function cairoStart(day: string): Date {
  const utc = new Date(`${day}T00:00:00Z`).getTime();
  for (const offset of [3, 2]) {
    const t = new Date(utc - offset * 3600_000);
    if (cairoDay(t) === day && hourFmt.format(t) === '00') return t;
  }
  return new Date(utc - 2 * 3600_000);
}

const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
const group = <T, K>(xs: T[], key: (x: T) => K) => {
  const m = new Map<K, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
};

@Injectable()
export class ReportsService {
  constructor(private readonly db: Db) {}

  async report(rid: string, from: string, to: string): Promise<Report> {
    const range = { gte: cairoStart(from), lt: new Date(cairoStart(to).getTime() + 24 * 3600_000) };
    const [orders, payments, moves, shifts, ratings] = await Promise.all([
      this.db.order.findMany({ where: { restaurantId: rid, createdAt: range }, include: { items: true } }),
      this.db.payment.findMany({ where: { restaurantId: rid, createdAt: range } }),
      this.db.stockMovement.findMany({ where: { restaurantId: rid, createdAt: range, reason: { in: ['SALE', 'RETURN', 'WASTE'] } } }),
      this.db.shift.findMany({ where: { restaurantId: rid, closedAt: range } }),
      this.db.rating.findMany({ where: { restaurantId: rid, createdAt: range } }),
    ]);
    // A sale is an order the restaurant accepted and did not cancel.
    const sold = orders.filter((o) => !['PENDING', 'REJECTED', 'CANCELLED'].includes(o.status));
    const cancelled = orders.filter((o) => o.status === 'CANCELLED');
    const prepared = orders.filter((o) => o.acceptedAt && o.readyAt);
    const sales = sum(sold, (o) => o.total);
    const paid = payments.filter((p) => p.kind === 'PAYMENT');
    const refunds = payments.filter((p) => p.kind === 'REFUND');
    const items = group(sold.flatMap((o) => o.items), (i) => i.itemId);
    return {
      from, to, sales,
      collected: sum(paid, (p) => p.amount) - sum(refunds, (p) => p.amount),
      refunds: sum(refunds, (p) => p.amount),
      discounts: sum(sold, (o) => o.discount),
      ordersCount: sold.length,
      averageTicket: sold.length ? Math.round(sales / sold.length) : 0,
      cancelledCount: cancelled.length,
      cancelledValue: sum(cancelled, (o) => o.total),
      rejectedCount: orders.filter((o) => o.status === 'REJECTED').length,
      ingredientCost: sum(moves.filter((m) => m.reason !== 'WASTE'), (m) => m.cost),
      wasteCost: sum(moves.filter((m) => m.reason === 'WASTE'), (m) => m.cost),
      shiftDifference: sum(shifts, (s) => (s.countedCash ?? 0) - (s.expectedCash ?? 0)),
      avgPrepMinutes: prepared.length
        ? Math.round(sum(prepared, (o) => o.readyAt!.getTime() - o.acceptedAt!.getTime()) / prepared.length / 60_000)
        : null,
      avgRating: ratings.length ? Math.round((sum(ratings, (r) => r.stars) / ratings.length) * 10) / 10 : null,
      ratingsCount: ratings.length,
      byDay: [...group(sold, (o) => cairoDay(o.createdAt))].sort().map(([date, os]) => ({ date, orders: os.length, sales: sum(os, (o) => o.total) })),
      byType: [...group(sold, (o) => o.type)].map(([type, os]) => ({ type: type as OrderType, orders: os.length, sales: sum(os, (o) => o.total) })),
      byMethod: [...group(payments, (p) => p.method)].map(([method, ps]) => ({
        method: method as PaymentMethod, amount: sum(ps, (p) => (p.kind === 'REFUND' ? -p.amount : p.amount)),
      })),
      byHour: [...group(sold, (o) => Number(hourFmt.format(o.createdAt)))].sort((a, b) => a[0] - b[0]).map(([hour, os]) => ({ hour, orders: os.length })),
      topItems: [...items.values()]
        .map((is) => ({ nameAr: is[0]!.nameAr, nameEn: is[0]!.nameEn, qty: sum(is, (i) => i.qty), sales: sum(is, (i) => i.lineTotal) }))
        .sort((a, b) => b.sales - a.sales)
        .slice(0, 10),
    };
  }
}
