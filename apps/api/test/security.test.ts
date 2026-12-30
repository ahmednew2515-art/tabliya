import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Notify } from '../src/core/notify';
import { AdminController } from '../src/http/admin.controller';
import { StaffController } from '../src/http/staff.controller';
import { Ctx, api, boot, join, key, login, menu, ok, settle, socket } from './helpers';

let ctx: Ctx;
beforeAll(async () => { ctx = await boot(); });
afterAll(() => ctx.close());

/** Every route of the staff and admin controllers, with ids replaced. */
function routes(id: string) {
  return [StaffController, AdminController].flatMap((c) => {
    const base = Reflect.getMetadata(PATH_METADATA, c) as string;
    return Object.getOwnPropertyNames(c.prototype).flatMap((name) => {
      const fn = (c.prototype as any)[name];
      const method = Reflect.getMetadata(METHOD_METADATA, fn) as number | undefined;
      if (method === undefined) return [];
      const path = `/${base}/${Reflect.getMetadata(PATH_METADATA, fn)}`.replace(/\/+/g, '/').replace(':id', id);
      const verb = ({ [RequestMethod.GET]: 'get', [RequestMethod.POST]: 'post', [RequestMethod.PUT]: 'put', [RequestMethod.DELETE]: 'del' } as const)[method as 0]!;
      return [{ verb, path, name }];
    });
  });
}

describe('authentication and roles', () => {
  it('rejects anonymous, guest and bad tokens on every staff route', async () => {
    const guest = await join(ctx, '1');
    const all = routes('x');
    expect(all.length).toBeGreaterThan(60);
    for (const r of all) {
      expect((await api(ctx)[r.verb](r.path)).status, r.path).toBe(401);
      expect((await api(ctx, 'garbage')[r.verb](r.path)).status, r.path).toBe(401);
      expect((await api(ctx, guest.token)[r.verb](r.path)).status, r.path).toBe(403);
    }
  });

  it('limits each role to its own job', async () => {
    const [waiter, kitchen, cashier, driver] = await Promise.all(['waiter', 'kitchen', 'cashier', 'driver'].map((r) => login(ctx, r)));
    await ok(waiter!.post('/orders/x/accept'), 403);
    await ok(waiter!.post('/shifts/open', { openingCash: 0 }), 403);
    await ok(kitchen!.post('/orders/x/payments'), 403);
    await ok(cashier!.get('/admin/reports'), 403);
    await ok(cashier!.post('/admin/items'), 403);
    await ok(driver!.get('/orders'), 403);
    await ok(driver!.get('/floor'), 403);
    await ok(api(ctx).post('/auth/login', { email: 'owner@lamma.demo', password: 'wrong' }), 401);
  });

  it('sets security headers and hides internals', async () => {
    const res = await api(ctx).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const bad = await api(ctx).post('/auth/login').set('Content-Type', 'application/json').send('{oops');
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toContain('at ');
  });
});

describe('tenant isolation', () => {
  it('never lets one restaurant read or change another', async () => {
    const a = await login(ctx, 'owner', 'lamma');
    const b = await login(ctx, 'owner', 'layl');
    const am = await menu(ctx, 'lamma');
    const guest = await join(ctx, '2', 'lamma');
    await ok(guest.post('/session/cart/items', { itemId: am.item('Cola').id, qty: 1 }));
    const order = await ok(guest.post('/session/orders', { idempotencyKey: key() }));
    await ok(guest.post('/session/calls', { type: 'WAITER' }));
    const callId = (await ok(a.get('/calls')))[0].id;
    const aIds = {
      order: order.id, table: guest.table.id, session: guest.sessionId, call: callId, item: am.items[0].id,
      category: am.categories[0].id, user: a.me.id,
      zone: (await ok(a.get('/admin/zones')))[0].id, station: (await ok(a.get('/stations')))[0].id,
      ingredient: (await ok(a.get('/admin/ingredients')))[0].id, coupon: (await ok(a.get('/admin/coupons')))[0].id,
      role: (await ok(a.get('/admin/roles'))).find((r: any) => r.key === 'WAITER').id,
    };
    const bStation = (await ok(b.get('/stations')))[0].id;
    const bm = await menu(ctx, 'layl');
    await ok(b.post('/shifts/open', { openingCash: 0 }));

    const attempts: Array<[string, () => any, number?]> = [
      ['read order', () => b.get(`/orders/${aIds.order}`)],
      ['accept', () => b.post(`/orders/${aIds.order}/accept`)],
      ['reject', () => b.post(`/orders/${aIds.order}/reject`, { reason: 'x' })],
      ['cancel', () => b.post(`/orders/${aIds.order}/cancel`, { reason: 'x' })],
      ['serve', () => b.post(`/orders/${aIds.order}/serve`)],
      ['kitchen', () => b.post(`/orders/${aIds.order}/kitchen`, { to: 'READY' })],
      ['discount', () => b.post(`/orders/${aIds.order}/discount`, { type: 'FIXED', value: 1, reason: 'x' })],
      ['pay', () => b.post(`/orders/${aIds.order}/payments`, { idempotencyKey: key(), amount: 1, method: 'CASH' })],
      ['refund', () => b.post(`/orders/${aIds.order}/refunds`, { amount: 1, method: 'CASH', reason: 'x' })],
      ['assign', () => b.post(`/orders/${aIds.order}/assign`, { driverId: b.me.id })],
      ['out', () => b.post(`/orders/${aIds.order}/out`)],
      ['delivered', () => b.post(`/orders/${aIds.order}/delivered`)],
      ['move', () => b.post(`/sessions/${aIds.session}/move`, { toTableId: aIds.table })],
      ['close', () => b.post(`/sessions/${aIds.session}/close`)],
      ['call', () => b.post(`/calls/${aIds.call}/done`)],
      ['soldout', () => b.post(`/items/${aIds.item}/availability`, { available: false })],
      ['category', () => b.put(`/admin/categories/${aIds.category}`, { nameAr: 'x', nameEn: 'x' })],
      ['category del', () => b.del(`/admin/categories/${aIds.category}`)],
      ['item', () => b.put(`/admin/items/${aIds.item}`, { nameAr: 'x', nameEn: 'x', price: 1, categoryId: bm.categories[0].id, stationId: bStation })],
      ['item into foreign category', () => b.post('/admin/items', { nameAr: 'x', nameEn: 'x', price: 1, categoryId: aIds.category, stationId: bStation })],
      ['item del', () => b.del(`/admin/items/${aIds.item}`)],
      ['table', () => b.put(`/admin/tables/${aIds.table}`, { label: 'x', seats: 1 })],
      ['rotate', () => b.post(`/admin/tables/${aIds.table}/rotate`)],
      ['table del', () => b.del(`/admin/tables/${aIds.table}`)],
      ['user', () => b.put(`/admin/users/${aIds.user}`, { name: 'x', email: 'x@x.co', roleId: aIds.role })],
      ['role', () => b.put(`/admin/roles/${aIds.role}`, { permissions: [] })],
      ['zone', () => b.put(`/admin/zones/${aIds.zone}`, { nameAr: 'x', nameEn: 'x', fee: 0 })],
      ['zone del', () => b.del(`/admin/zones/${aIds.zone}`)],
      ['station', () => b.put(`/admin/stations/${aIds.station}`, { nameAr: 'x', nameEn: 'x' })],
      ['ingredient', () => b.put(`/admin/ingredients/${aIds.ingredient}`, { name: 'x', unit: 'G' })],
      ['stock', () => b.post(`/admin/ingredients/${aIds.ingredient}/stock`, { type: 'PURCHASE', qty: 1 })],
      ['ingredient del', () => b.del(`/admin/ingredients/${aIds.ingredient}`)],
      ['recipe', () => b.get(`/admin/items/${aIds.item}/recipe`)],
      ['recipe put', () => b.put(`/admin/items/${aIds.item}/recipe`, { lines: [] })],
      ['coupon', () => b.put(`/admin/coupons/${aIds.coupon}`, { code: 'ABC', nameAr: 'x', nameEn: 'x', type: 'FIXED', value: 1 })],
      ['coupon del', () => b.del(`/admin/coupons/${aIds.coupon}`)],
    ];
    for (const [name, run] of attempts) expect((await run()).status, name).toBe(404);

    // Lists only ever contain the caller's own rows.
    expect(await ok(b.get('/orders'))).toEqual([]);
    expect(await ok(b.get('/calls'))).toEqual([]);
    expect(await ok(b.get('/notifications?screen=cashier'))).toEqual([]);
    expect((await ok(b.get('/admin/audit'))).every((x: any) => x.userName === 'الحاج سيد')).toBe(true);
    expect((await ok(b.get('/floor'))).every((t: any) => !t.session)).toBe(true);
    // A foreign item cannot be ordered, and the untouched order is intact.
    await ok(b.post('/orders', { idempotencyKey: key(), type: 'TAKEAWAY', lines: [{ itemId: am.item('Cola').id, qty: 1 }] }), 422);
    expect((await ok(a.get(`/orders/${aIds.order}`))).status).toBe('PENDING');
  });

  it('delivers realtime events only to the right rooms', async () => {
    const [aCash, bCash, aKitchen] = await Promise.all([login(ctx, 'cashier'), login(ctx, 'cashier', 'layl'), login(ctx, 'kitchen')]);
    const mine = await join(ctx, '8');
    const other = await join(ctx, '9');
    const socks = {
      cashier: await socket(ctx, { token: aCash.token, screen: 'cashier' }),
      foreign: await socket(ctx, { token: bCash.token, screen: 'cashier' }),
      // Asking for a screen without its permission grants nothing.
      sneaky: await socket(ctx, { token: aKitchen.token, screen: 'cashier' }),
      mine: await socket(ctx, { token: mine.token }),
      other: await socket(ctx, { token: other.token }),
    };
    await expect(socket(ctx, { token: 'forged' })).rejects.toThrow();
    socks.other.emit('join', `${aCash.me.restaurant.id}|cashier`);

    const am = await menu(ctx);
    await ok(mine.post('/session/cart/items', { itemId: am.item('Cola').id, qty: 1 }));
    const o = await ok(mine.post('/session/orders', { idempotencyKey: key() }));
    await ok(aCash.post(`/orders/${o.id}/accept`));
    await settle();

    const kinds = (s: { events: any[] }) => s.events.filter((e) => e.name === 'notify').map((e) => e.kind);
    expect(kinds(socks.cashier)).toContain('order.new');
    expect(kinds(socks.sneaky)).not.toContain('order.new');
    expect(kinds(socks.mine)).toContain('order.accepted');
    expect(socks.foreign.events).toEqual([]);
    expect(socks.other.events.filter((e) => e.name === 'notify' || e.topic === 'orders')).toEqual([]);
    Object.values(socks).forEach((s) => s.close());
  });

  it('sends web push only to subscribers of the audience and only to real push services', async () => {
    const cashier = await login(ctx, 'cashier');
    const sub = (endpoint: string) => ({ endpoint, keys: { p256dh: 'BPk', auth: 'abc' }, lang: 'ar' });
    await ok(cashier.post('/push?screen=cashier', sub('https://169.254.169.254/latest')), 422);
    await ok(cashier.post('/push?screen=cashier', sub('https://fcm.googleapis.com/fcm/send/abc')));
    const sent: string[] = [];
    const notify = ctx.app.get(Notify);
    notify.sendPush = (async (_s: unknown, payload: string) => { sent.push(JSON.parse(payload).body); return {} as never; }) as never;
    const am = await menu(ctx);
    const g = await join(ctx, '10');
    await ok(g.post('/session/cart/items', { itemId: am.item('Cola').id, qty: 1 }));
    await ok(g.post('/session/orders', { idempotencyKey: key() }));
    await settle();
    expect(sent.some((b) => b.startsWith('طلب جديد من ترابيزة 10'))).toBe(true);
  });
});

describe('rate limiting', () => {
  it('slows down password guessing', async () => {
    process.env.THROTTLE_MULTIPLIER = '1';
    const codes: number[] = [];
    for (let i = 0; i < 14; i++) codes.push((await api(ctx).post('/auth/login', { email: 'no@one.demo', password: 'x' })).status);
    process.env.THROTTLE_MULTIPLIER = '1000';
    expect(codes).toContain(429);
  });
});
