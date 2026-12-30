import { Injectable } from '@nestjs/common';
import type { Guest } from '../core/auth';
import { invalid } from '../core/errors';
import { Db } from '../core/prisma';
import { PaymentsService } from './payments';

/** What a real payment provider would have to implement. */
export interface PaymentGateway {
  charge(amount: number, reference: string): Promise<{ ok: boolean; transactionId: string }>;
}

/** DEMO ONLY: approves every charge and moves no money. */
export const demoProvider: PaymentGateway = {
  async charge(_amount, reference) {
    return { ok: true, transactionId: `demo_${reference}` };
  },
};

@Injectable()
export class DemoGateway {
  readonly provider: PaymentGateway = demoProvider;
  constructor(private readonly db: Db, private readonly payments: PaymentsService) {}

  /** Spreads one payment over the table's unpaid orders, oldest first. */
  async payTable(g: Guest, amount: number, key: string) {
    if (await this.db.payment.count({ where: { restaurantId: g.rid, idempotencyKey: { startsWith: `${key}:` } } })) return;
    const orders = await this.db.order.findMany({
      where: {
        restaurantId: g.rid, sessionId: g.sessionId,
        status: { in: ['ACCEPTED', 'PREPARING', 'READY', 'SERVED'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    const due = orders.reduce((s, o) => s + o.total - o.paid, 0);
    if (amount > due) throw invalid('over_payment', 'المبلغ أكبر من المطلوب', 'Amount is more than what is due');
    const charge = await this.provider.charge(amount, key);
    if (!charge.ok) throw invalid('declined', 'الدفع اترفض', 'Payment declined');
    let left = amount;
    await this.db.tx(async (tx) => {
      for (const o of orders) {
        const part = Math.min(left, o.total - o.paid);
        if (part <= 0) continue;
        await this.payments.record(tx, g.rid, o.id, { amount: part, method: 'ONLINE_DEMO', idempotencyKey: `${key}:${o.id}` }, { id: null, name: g.name });
        left -= part;
      }
    });
    for (const o of orders) await this.payments.done(g.rid, o.id);
  }
}
