import { Body, Controller, Get, Header, HttpCode, Param, Post, Res } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { assistantInput, joinTableInput, onlineOrderInput, quoteInput } from '@tabliya/contracts';
import type { Response } from 'express';
import type { z } from 'zod';
import { Access, signToken } from '../core/auth';
import { env } from '../core/env';
import { invalid, notFound, zod } from '../core/errors';
import { Notify } from '../core/notify';
import { Db } from '../core/prisma';
import { AdminService } from '../domain/admin';
import { AssistantService } from '../domain/assistant';
import { FloorService } from '../domain/floor';
import { MenuService } from '../domain/menu';
import { OrdersService } from '../domain/orders';

const limit = (n: number) => Throttle({ default: { limit: () => n * env.throttleMultiplier, ttl: 60_000 } });

@Controller()
@Access('public')
export class PublicController {
  constructor(
    private readonly db: Db, private readonly menus: MenuService, private readonly orders: OrdersService,
    private readonly floor: FloorService, private readonly admin: AdminService, private readonly assistant: AssistantService,
    private readonly notify: Notify,
  ) {}

  @Get('health')
  @SkipThrottle()
  async health() {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true, mode: env.local ? 'local' : 'cloud' };
  }

  @Get('push/key')
  pushKey() {
    return { key: this.notify.publicKey };
  }

  /** Accounts and table links for trying the demo data. Off unless DEMO_MODE=true. */
  @Get('public/demo')
  async demo() {
    if (!env.demo) return { enabled: false, restaurants: [] };
    const rs = await this.db.restaurant.findMany({ where: { slug: { in: ['lamma', 'layl'] } }, orderBy: { slug: 'asc' } });
    const restaurants = await Promise.all(
      rs.map(async (r) => ({
        slug: r.slug, nameAr: r.nameAr, nameEn: r.nameEn,
        tables: (await this.db.table.findMany({ where: { restaurantId: r.id, active: true, label: { in: ['1', '2', '3'] } }, orderBy: { label: 'asc' } }))
          .map((t) => ({ label: t.label, qrToken: t.qrToken })),
      })),
    );
    return { enabled: true, restaurants };
  }

  @Get('assets/:id')
  @SkipThrottle()
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @Header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
  async asset(@Param('id') id: string, @Res() res: Response) {
    const a = await this.db.asset.findUnique({ where: { id } });
    if (!a) throw notFound();
    res.type(a.mime).send(Buffer.from(a.bytes));
  }

  @Get('public/restaurants/:slug/menu')
  async menu(@Param('slug') slug: string) {
    return this.menus.menu((await this.menus.restaurantBySlug(slug)).id);
  }

  @Get('public/restaurants/:slug/zones')
  async zones(@Param('slug') slug: string) {
    return this.admin.zones((await this.menus.restaurantBySlug(slug)).id, true);
  }

  @Post('public/restaurants/:slug/quote')
  @HttpCode(200)
  async quote(@Param('slug') slug: string, @Body(zod(quoteInput)) body: z.output<typeof quoteInput>) {
    return this.orders.quote((await this.menus.restaurantBySlug(slug)).id, body);
  }

  @Post('public/restaurants/:slug/orders')
  @limit(12)
  async order(@Param('slug') slug: string, @Body(zod(onlineOrderInput)) body: z.output<typeof onlineOrderInput>) {
    const rid = (await this.menus.restaurantBySlug(slug)).id;
    const dup = await this.db.order.count({ where: { restaurantId: rid, idempotencyKey: body.idempotencyKey } });
    if (!dup) {
      const open = await this.db.order.count({
        where: { restaurantId: rid, status: 'PENDING', source: { in: ['ONLINE', 'KIOSK'] }, customer: { phone: body.customer.phone } },
      });
      if (open >= 3) throw invalid('too_many_pending', 'عندك طلبات لسه مستنية القبول', 'You already have orders waiting');
    }
    const { order } = await this.orders.create({
      rid, type: body.type, source: body.kiosk ? 'KIOSK' : 'ONLINE', idempotencyKey: body.idempotencyKey,
      actor: { id: null, name: body.customer.name }, lines: body.lines, zoneId: body.zoneId,
      customer: body.customer, address: body.customer.address, note: body.note, couponCode: body.couponCode,
    });
    return { order, token: signToken({ kind: 'order', rid, orderId: order.id }, '48h') };
  }

  @Post('public/restaurants/:slug/assistant')
  @HttpCode(200)
  @limit(10)
  async suggest(@Param('slug') slug: string, @Body(zod(assistantInput)) body: z.output<typeof assistantInput>) {
    const rid = (await this.menus.restaurantBySlug(slug)).id;
    return this.assistant.suggest(body, await this.menus.menu(rid));
  }

  @Get('public/tables/:qr')
  peek(@Param('qr') qr: string) {
    return this.floor.peek(qr);
  }

  @Post('public/tables/:qr/join')
  @limit(40)
  join(@Param('qr') qr: string, @Body(zod(joinTableInput)) body: z.output<typeof joinTableInput>) {
    return this.floor.join(qr, body);
  }
}
