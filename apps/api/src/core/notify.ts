import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Lang, NotificationKind, NotificationParams, notificationText } from '@tabliya/contracts';
import webpush from 'web-push';
import { env } from './env';
import { Db } from './prisma';
import { Realtime, room } from './realtime';

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

/** The server posts to subscription endpoints, so only real push services are accepted. */
export function isPushEndpoint(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

@Injectable()
export class Notify implements OnModuleInit {
  private readonly log = new Logger('Notify');
  publicKey: string | null = null;
  /** Overridable in tests. */
  sendPush = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) =>
    webpush.sendNotification(sub, payload, { TTL: 600 });

  constructor(private readonly db: Db, private readonly rt: Realtime) {}

  async onModuleInit() {
    if (env.local) return;
    let publicKey = process.env.VAPID_PUBLIC_KEY;
    let privateKey = process.env.VAPID_PRIVATE_KEY;
    if (!publicKey || !privateKey) {
      const generated = webpush.generateVAPIDKeys();
      const row = await this.db.systemConfig.upsert({
        where: { key: 'vapid' }, update: {}, create: { key: 'vapid', value: JSON.stringify(generated) },
      });
      ({ publicKey, privateKey } = JSON.parse(row.value) as { publicKey: string; privateKey: string });
    }
    webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com', publicKey, privateKey);
    this.publicKey = publicKey;
  }

  async send(rid: string, audiences: Array<string | null | undefined>, kind: NotificationKind, params: NotificationParams) {
    const to = [...new Set(audiences.filter((a): a is string => !!a))];
    if (!to.length) return;
    const n = await this.db.notification.create({ data: { restaurantId: rid, audiences: to, kind, params } });
    const rooms = to.map((a) => room(rid, a));
    this.rt.server?.to(rooms).emit('notify', { id: n.id, kind, params, createdAt: n.createdAt.toISOString() });
    this.rt.server?.to(rooms).emit('change', { topic: 'notifications' });
    if (this.publicKey) void this.push(rid, to, n.id, kind, params).catch((e) => this.log.warn(String(e)));
  }

  private async push(rid: string, to: string[], id: string, kind: NotificationKind, params: NotificationParams) {
    const subs = await this.db.pushSubscription.findMany({ where: { restaurantId: rid, audiences: { hasSome: to } } });
    await Promise.all(
      subs.map(async (s) => {
        const body = notificationText(kind, params, s.lang as Lang);
        try {
          await this.sendPush({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ id, title: s.lang === 'ar' ? 'طبلية' : 'Tabliya', body }));
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await this.db.pushSubscription.delete({ where: { id: s.id } });
          else this.log.warn(`push failed: ${status ?? e}`);
        }
      }),
    );
  }
}
