import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  callInput, cartAddInput, cartUpdateInput, demoPayInput, pushInput, ratingInput, tableOrderInput,
} from '@tabliya/contracts';
import type { z } from 'zod';
import { Access, Guest, Tracker, Who } from '../core/auth';
import { conflict, notFound, zod } from '../core/errors';
import { Db } from '../core/prisma';
import { FloorService } from '../domain/floor';
import { OrdersService } from '../domain/orders';
import { PaymentsService } from '../domain/payments';
import { DemoGateway } from '../domain/gateway';
import { Inbox } from './notifications';

async function rate(db: Db, rid: string, orderId: string, body: { stars: number; comment?: string }) {
  const o = await db.order.findFirst({ where: { id: orderId, restaurantId: rid } });
  if (!o) throw notFound();
  if (!['SERVED', 'DELIVERED', 'PAID'].includes(o.status))
    throw conflict('not_yet', 'قيّم بعد ما الطلب يوصلك', 'Rate after you receive your order');
  await db.rating.upsert({
    where: { orderId }, update: { stars: body.stars, comment: body.comment ?? '' },
    create: { restaurantId: rid, orderId, stars: body.stars, comment: body.comment ?? '' },
  });
  return { ok: true };
}

/** Customers sitting at a table. */
@Controller('session')
@Access('guest')
export class SessionController {
  constructor(
    private readonly db: Db, private readonly floor: FloorService, private readonly orders: OrdersService,
    private readonly payments: PaymentsService, private readonly inbox: Inbox, private readonly gateway: DemoGateway,
  ) {}

  @Get()
  view(@Who() g: Guest) {
    return this.floor.session(g);
  }
  @Get('cart')
  cart(@Who() g: Guest) {
    return this.floor.cart(g);
  }
  @Post('cart/items')
  add(@Who() g: Guest, @Body(zod(cartAddInput)) body: z.output<typeof cartAddInput>) {
    return this.floor.add(g, body);
  }
  @Patch('cart/items/:id')
  update(@Who() g: Guest, @Param('id') id: string, @Body(zod(cartUpdateInput)) body: z.output<typeof cartUpdateInput>) {
    return this.floor.update(g, id, body.qty);
  }
  @Post('orders')
  submit(@Who() g: Guest, @Body(zod(tableOrderInput)) body: z.output<typeof tableOrderInput>) {
    return this.floor.submit(g, body);
  }
  @Post('calls')
  call(@Who() g: Guest, @Body(zod(callInput)) body: z.output<typeof callInput>) {
    return this.floor.call(g, body.type);
  }

  /** Pays part of the table's bill through the demo gateway. No real money moves. */
  @Post('pay-demo')
  @HttpCode(200)
  async payDemo(@Who() g: Guest, @Body(zod(demoPayInput)) body: z.output<typeof demoPayInput>) {
    await this.gateway.payTable(g, body.amount, body.idempotencyKey);
    return this.floor.session(g);
  }

  @Post('orders/:id/rating')
  async rating(@Who() g: Guest, @Param('id') id: string, @Body(zod(ratingInput)) body: z.output<typeof ratingInput>) {
    if (!(await this.db.order.count({ where: { id, restaurantId: g.rid, sessionId: g.sessionId } }))) throw notFound();
    return rate(this.db, g.rid, id, body);
  }

  @Get('notifications')
  notifications(@Who() g: Guest) {
    return this.inbox.list(g.rid, [`s:${g.sessionId}`], g.guestId);
  }
  @Post('notifications/read')
  @HttpCode(200)
  read(@Who() g: Guest) {
    return this.inbox.markRead(g.rid, [`s:${g.sessionId}`], g.guestId);
  }
  @Post('push')
  push(@Who() g: Guest, @Body(zod(pushInput)) body: z.output<typeof pushInput>) {
    return this.inbox.subscribe(g.rid, [`s:${g.sessionId}`], g.guestId, body);
  }
}

/** Delivery and takeaway customers, holding the token returned when they ordered. */
@Controller('track')
@Access('order')
export class TrackController {
  constructor(private readonly db: Db, private readonly orders: OrdersService, private readonly inbox: Inbox) {}

  @Get()
  view(@Who() t: Tracker) {
    return this.orders.view(t.rid, t.orderId);
  }
  @Post('cancel')
  @HttpCode(200)
  async cancel(@Who() t: Tracker) {
    const o = await this.orders.row(t.rid, t.orderId);
    if (o.status !== 'PENDING') throw conflict('too_late', 'الطلب اتقبل، كلّم المطعم', 'Already accepted, call the restaurant');
    return this.orders.transition(t.rid, t.orderId, 'CANCELLED', { id: null, name: o.customer?.name ?? 'الزبون' }, 'الزبون لغى الطلب');
  }
  @Post('rating')
  rating(@Who() t: Tracker, @Body(zod(ratingInput)) body: z.output<typeof ratingInput>) {
    return rate(this.db, t.rid, t.orderId, body);
  }
  @Get('notifications')
  notifications(@Who() t: Tracker) {
    return this.inbox.list(t.rid, [`o:${t.orderId}`], t.orderId);
  }
  @Post('notifications/read')
  @HttpCode(200)
  read(@Who() t: Tracker) {
    return this.inbox.markRead(t.rid, [`o:${t.orderId}`], t.orderId);
  }
  @Post('push')
  push(@Who() t: Tracker, @Body(zod(pushInput)) body: z.output<typeof pushInput>) {
    return this.inbox.subscribe(t.rid, [`o:${t.orderId}`], t.orderId, body);
  }
}
