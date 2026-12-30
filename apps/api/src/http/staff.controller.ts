import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  KITCHEN_STATUSES, assignDriverInput, closeShiftInput, discountInput, kitchenInput, moveTableInput, openShiftInput,
  paymentInput, pushInput, reasonInput, refundInput, settleInput, soldOutInput, staffOrderInput,
} from '@tabliya/contracts';
import type { z } from 'zod';
import { Can, Staff, Who } from '../core/auth';
import { forbidden, zod } from '../core/errors';
import { staffAudiences } from '../core/realtime';
import { AdminService } from '../domain/admin';
import { DeliveryService } from '../domain/delivery';
import { FloorService } from '../domain/floor';
import { MenuService } from '../domain/menu';
import { OrdersService, staffActor } from '../domain/orders';
import { PaymentsService } from '../domain/payments';
import { cairoDay, cairoStart } from '../domain/reports';
import { Inbox } from './notifications';

@Controller()
export class StaffController {
  constructor(
    private readonly orders: OrdersService, private readonly floorSvc: FloorService, private readonly payments: PaymentsService,
    private readonly delivery: DeliveryService, private readonly menus: MenuService, private readonly admin: AdminService,
    private readonly inbox: Inbox,
  ) {}

  @Get('staff/menu')
  menu(@Who() s: Staff) {
    return this.menus.menu(s.rid, true);
  }
  @Get('staff/zones')
  zones(@Who() s: Staff) {
    return this.admin.zones(s.rid, true);
  }
  @Get('stations')
  stations(@Who() s: Staff) {
    return this.admin.stations(s.rid);
  }

  // ---------- orders ----------

  @Get('orders')
  @Can('orders.view')
  list(@Who() s: Staff, @Query('scope') scope?: string) {
    if (scope === 'kitchen')
      return this.orders.list(s.rid, { status: { in: KITCHEN_STATUSES }, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } });
    if (scope === 'today') return this.orders.list(s.rid, { createdAt: { gte: cairoStart(cairoDay(new Date())) } }, 500);
    return this.orders.list(s.rid, { status: { notIn: ['PAID', 'REJECTED', 'CANCELLED'] } });
  }

  @Get('orders/:id')
  @Can('orders.view')
  one(@Who() s: Staff, @Param('id') id: string) {
    return this.orders.view(s.rid, id);
  }

  @Post('orders')
  @Can('orders.create')
  async create(@Who() s: Staff, @Body(zod(staffOrderInput)) body: z.output<typeof staffOrderInput>) {
    let sessionId: string | null = null;
    if (body.type === 'DINE_IN') sessionId = await this.floorSvc.sessionFor(s.rid, body.tableId!);
    const { order } = await this.orders.create({
      rid: s.rid, type: body.type, source: s.roleKey === 'WAITER' ? 'WAITER' : 'POS', idempotencyKey: body.idempotencyKey,
      actor: staffActor(s), lines: body.lines, tableId: body.type === 'DINE_IN' ? body.tableId : null, sessionId,
      zoneId: body.zoneId, customer: body.customer, address: body.customer?.address, note: body.note,
    });
    return order;
  }

  @Post('orders/:id/accept')
  @HttpCode(200)
  @Can('orders.accept')
  accept(@Who() s: Staff, @Param('id') id: string) {
    return this.orders.transition(s.rid, id, 'ACCEPTED', staffActor(s));
  }
  @Post('orders/:id/reject')
  @HttpCode(200)
  @Can('orders.accept')
  reject(@Who() s: Staff, @Param('id') id: string, @Body(zod(reasonInput)) body: z.output<typeof reasonInput>) {
    return this.orders.transition(s.rid, id, 'REJECTED', staffActor(s), body.reason);
  }
  @Post('orders/:id/cancel')
  @HttpCode(200)
  @Can('orders.cancel')
  cancel(@Who() s: Staff, @Param('id') id: string, @Body(zod(reasonInput)) body: z.output<typeof reasonInput>) {
    return this.orders.transition(s.rid, id, 'CANCELLED', staffActor(s), body.reason);
  }
  @Post('orders/:id/serve')
  @HttpCode(200)
  @Can('floor.use', 'payments.take')
  serve(@Who() s: Staff, @Param('id') id: string) {
    return this.orders.transition(s.rid, id, 'SERVED', staffActor(s));
  }
  @Post('orders/:id/kitchen')
  @HttpCode(200)
  @Can('kitchen.use')
  kitchen(@Who() s: Staff, @Param('id') id: string, @Body(zod(kitchenInput)) body: z.output<typeof kitchenInput>) {
    return this.orders.kitchen(s, id, body.to, body.stationId);
  }
  @Post('orders/:id/discount')
  @HttpCode(200)
  @Can('discounts.apply')
  discount(@Who() s: Staff, @Param('id') id: string, @Body(zod(discountInput)) body: z.output<typeof discountInput>) {
    return this.orders.discount(s, id, body);
  }
  @Post('orders/:id/payments')
  @HttpCode(200)
  @Can('payments.take')
  pay(@Who() s: Staff, @Param('id') id: string, @Body(zod(paymentInput)) body: z.output<typeof paymentInput>) {
    return this.payments.pay(s, id, body);
  }
  @Post('orders/:id/refunds')
  @HttpCode(200)
  @Can('refunds.apply')
  refund(@Who() s: Staff, @Param('id') id: string, @Body(zod(refundInput)) body: z.output<typeof refundInput>) {
    return this.payments.refund(s, id, body);
  }

  // ---------- delivery ----------

  @Post('orders/:id/assign')
  @HttpCode(200)
  @Can('delivery.manage')
  assign(@Who() s: Staff, @Param('id') id: string, @Body(zod(assignDriverInput)) body: z.output<typeof assignDriverInput>) {
    return this.delivery.assign(s, id, body.driverId);
  }
  @Post('orders/:id/out')
  @HttpCode(200)
  @Can('delivery.drive', 'delivery.manage')
  out(@Who() s: Staff, @Param('id') id: string) {
    return this.delivery.out(s, id);
  }
  @Post('orders/:id/delivered')
  @HttpCode(200)
  @Can('delivery.drive', 'delivery.manage')
  delivered(@Who() s: Staff, @Param('id') id: string) {
    return this.delivery.delivered(s, id);
  }
  @Get('delivery/drivers')
  @Can('delivery.manage')
  drivers(@Who() s: Staff) {
    return this.delivery.summary(s.rid);
  }
  @Post('delivery/settle')
  @HttpCode(200)
  @Can('delivery.manage')
  settle(@Who() s: Staff, @Body(zod(settleInput)) body: z.output<typeof settleInput>) {
    if (!s.permissions.includes('shifts.use')) throw forbidden();
    return this.delivery.settle(s, body.driverId);
  }
  @Get('driver/orders')
  @Can('delivery.drive')
  driverOrders(@Who() s: Staff) {
    return this.delivery.mine(s);
  }

  // ---------- floor ----------

  @Get('floor')
  @Can('floor.use')
  floor(@Who() s: Staff) {
    return this.floorSvc.floor(s);
  }
  @Post('sessions/:id/move')
  @HttpCode(200)
  @Can('floor.use')
  move(@Who() s: Staff, @Param('id') id: string, @Body(zod(moveTableInput)) body: z.output<typeof moveTableInput>) {
    return this.floorSvc.move(s, id, body.toTableId);
  }
  @Post('sessions/:id/close')
  @HttpCode(200)
  @Can('floor.use')
  close(@Who() s: Staff, @Param('id') id: string) {
    return this.floorSvc.close(s, id);
  }
  @Get('calls')
  @Can('floor.use')
  calls(@Who() s: Staff) {
    return this.floorSvc.calls(s.rid);
  }
  @Post('calls/:id/done')
  @HttpCode(200)
  @Can('floor.use')
  answer(@Who() s: Staff, @Param('id') id: string) {
    return this.floorSvc.answer(s, id);
  }
  @Post('items/:id/availability')
  @HttpCode(200)
  @Can('items.soldout', 'menu.manage')
  availability(@Who() s: Staff, @Param('id') id: string, @Body(zod(soldOutInput)) body: z.output<typeof soldOutInput>) {
    return this.admin.setAvailability(s, id, body.available);
  }

  // ---------- shifts ----------

  @Get('shifts/current')
  @Can('shifts.use')
  async shift(@Who() s: Staff) {
    return { shift: await this.payments.current(s) };
  }
  @Post('shifts/open')
  @Can('shifts.use')
  open(@Who() s: Staff, @Body(zod(openShiftInput)) body: z.output<typeof openShiftInput>) {
    return this.payments.open(s, body.openingCash);
  }
  @Post('shifts/close')
  @HttpCode(200)
  @Can('shifts.use')
  closeShift(@Who() s: Staff, @Body(zod(closeShiftInput)) body: z.output<typeof closeShiftInput>) {
    return this.payments.close(s, body.countedCash, body.note);
  }
  @Get('shifts')
  @Can('reports.view')
  shifts(@Who() s: Staff) {
    return this.payments.recent(s.rid);
  }

  // ---------- notifications ----------

  @Get('notifications')
  notifications(@Who() s: Staff, @Query('screen') screen?: string) {
    return this.inbox.list(s.rid, staffAudiences(s, screen), s.userId);
  }
  @Post('notifications/read')
  @HttpCode(200)
  read(@Who() s: Staff, @Query('screen') screen?: string) {
    return this.inbox.markRead(s.rid, staffAudiences(s, screen), s.userId);
  }
  @Post('push')
  push(@Who() s: Staff, @Body(zod(pushInput)) body: z.output<typeof pushInput>, @Query('screen') screen?: string) {
    return this.inbox.subscribe(s.rid, staffAudiences(s, screen), s.userId, body);
  }
}
