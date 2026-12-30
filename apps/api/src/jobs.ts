import { Injectable, OnModuleDestroy, OnModuleInit, Logger } from '@nestjs/common';
import { Notify } from './core/notify';
import { Db } from './core/prisma';

/** Alerts managers once about orders that have been cooking too long. */
@Injectable()
export class Jobs implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly db: Db, private readonly notify: Notify) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.lateOrders().catch((e) => new Logger('Jobs').error(e)), 30_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async lateOrders(now = Date.now()) {
    const rows = await this.db.order.findMany({
      where: { status: { in: ['ACCEPTED', 'PREPARING'] }, lateNotifiedAt: null, acceptedAt: { lt: new Date(now - 60_000) } },
    });
    if (!rows.length) return;
    const restaurants = await this.db.restaurant.findMany({ where: { id: { in: rows.map((o) => o.restaurantId) } } });
    for (const o of rows) {
      const after = restaurants.find((r) => r.id === o.restaurantId)!.lateAfterMin;
      if (now - o.acceptedAt!.getTime() < after * 60_000) continue;
      const claimed = await this.db.order.updateMany({ where: { id: o.id, lateNotifiedAt: null }, data: { lateNotifiedAt: new Date(now) } });
      if (claimed.count) await this.notify.send(o.restaurantId, ['managers'], 'order.late', { number: o.number, minutes: after });
    }
  }
}
