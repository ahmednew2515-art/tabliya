import { Injectable } from '@nestjs/common';
import type { NotificationKind, NotificationParams, NotificationView } from '@tabliya/contracts';
import { forbidden, invalid } from '../core/errors';
import { isPushEndpoint } from '../core/notify';
import { Db } from '../core/prisma';

@Injectable()
export class Inbox {
  constructor(private readonly db: Db) {}

  async list(rid: string, audiences: string[], reader: string): Promise<NotificationView[]> {
    const rows = await this.db.notification.findMany({
      where: { restaurantId: rid, audiences: { hasSome: audiences }, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
      orderBy: { createdAt: 'desc' }, take: 50,
    });
    return rows.map((n) => ({
      id: n.id, kind: n.kind as NotificationKind, params: n.params as NotificationParams,
      createdAt: n.createdAt.toISOString(), read: n.readBy.includes(reader),
    }));
  }

  async markRead(rid: string, audiences: string[], reader: string) {
    await this.db.$executeRaw`
      UPDATE "Notification" SET "readBy" = array_append("readBy", ${reader})
      WHERE "restaurantId" = ${rid} AND "audiences" && ${audiences}::text[] AND NOT (${reader} = ANY("readBy"))`;
    return { ok: true };
  }

  async subscribe(
    rid: string, audiences: string[], owner: string,
    sub: { endpoint: string; keys: { p256dh: string; auth: string }; lang: string },
  ) {
    if (!audiences.length) throw forbidden();
    if (!isPushEndpoint(sub.endpoint)) throw invalid('bad_endpoint', 'خدمة الإشعارات دي مش مدعومة', 'Unsupported push service');
    const data = { p256dh: sub.keys.p256dh, auth: sub.keys.auth, lang: sub.lang, audiences, owner };
    await this.db.pushSubscription.upsert({
      where: { restaurantId_endpoint: { restaurantId: rid, endpoint: sub.endpoint } },
      update: data, create: { restaurantId: rid, endpoint: sub.endpoint, ...data },
    });
    return { ok: true };
  }
}
