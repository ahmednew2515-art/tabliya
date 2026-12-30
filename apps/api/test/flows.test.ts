import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Jobs } from '../src/jobs';
import { Ctx, api, boot, join, key, login, menu, ok } from './helpers';

let ctx: Ctx;
let cashier: Awaited<ReturnType<typeof login>>, kitchen: typeof cashier, waiter: typeof cashier, driver: typeof cashier, owner: typeof cashier;
let m: Awaited<ReturnType<typeof menu>>;

beforeAll(async () => {
  ctx = await boot();
  [cashier, kitchen, waiter, driver, owner] = await Promise.all(
    ['cashier', 'kitchen', 'waiter', 'driver', 'owner'].map((r) => login(ctx, r)),
  ) as any;
  m = await menu(ctx);
});
afterAll(() => ctx.close());

const kofta = () => {
  const i = m.item('Baladi kofta');
  return { itemId: i.id, qty: 2, modifierIds: [i.modifierGroups[0].modifiers[2].id] };
};

describe('dine-in: table to paid', () => {
  it('runs the whole journey with server-side pricing', async () => {
    const a = await join(ctx, '2');
    const b = await join(ctx, '2');
    expect(b.sessionId).toBe(a.sessionId);

    await ok(a.post('/session/cart/items', { ...kofta(), price: 1, unitPrice: 1 }));
    const cart = await ok(b.post('/session/cart/items', { itemId: m.item('Cola').id, qty: 1 }));
    // (135 + 120) * 2 + 25 = 535 pounds, whatever the client claims
    expect(cart.subtotal).toBe(53500);
    expect(cart.total).toBe(53500 + 6420 + 8389);

    const k = key();
    const order = await ok(a.post('/session/orders', { idempotencyKey: k }));
    expect(order.status).toBe('PENDING');
    expect(order.total).toBe(cart.total);
    const again = await ok(a.post('/session/orders', { idempotencyKey: k }));
    expect(again.id).toBe(order.id);
    expect((await ok(b.get('/session/cart'))).lines).toEqual([]);

    // Not the kitchen's job yet, and no shortcuts in the state machine.
    await ok(kitchen.post(`/orders/${order.id}/kitchen`, { to: 'READY' }), 409);
    await ok(cashier.post(`/orders/${order.id}/serve`), 409);
    expect((await ok(cashier.post(`/orders/${order.id}/accept`))).status).toBe('ACCEPTED');
    await ok(cashier.post(`/orders/${order.id}/accept`), 409);

    expect((await ok(kitchen.post(`/orders/${order.id}/kitchen`, { to: 'PREPARING' }))).status).toBe('PREPARING');
    const grill = order.items[0].stationId;
    expect((await ok(kitchen.post(`/orders/${order.id}/kitchen`, { to: 'READY', stationId: grill }))).status).toBe('PREPARING');
    expect((await ok(kitchen.post(`/orders/${order.id}/kitchen`, { to: 'READY' }))).status).toBe('READY');
    expect((await ok(waiter.post(`/orders/${order.id}/serve`))).status).toBe('SERVED');

    await ok(cashier.post(`/orders/${order.id}/payments`, { idempotencyKey: key(), amount: 100, method: 'CASH' }), 409);
    await ok(cashier.post('/shifts/open', { openingCash: 50000 }));
    await ok(cashier.post(`/orders/${order.id}/payments`, { idempotencyKey: key(), amount: order.total + 1, method: 'CASH' }), 422);
    const half = Math.floor(order.total / 2);
    const k1 = key();
    await ok(cashier.post(`/orders/${order.id}/payments`, { idempotencyKey: k1, amount: half, method: 'CASH' }));
    const same = await ok(cashier.post(`/orders/${order.id}/payments`, { idempotencyKey: k1, amount: half, method: 'CASH' }));
    expect(same.paid).toBe(half);
    const paid = await ok(cashier.post(`/orders/${order.id}/payments`, { idempotencyKey: key(), amount: order.total - half, method: 'CARD' }));
    expect(paid.status).toBe('PAID');
    expect((await ok(a.get('/session'))).status).toBe('CLOSED');
    await ok(a.post('/session/cart/items', kofta()), 410);
    await ok(a.post(`/session/orders/${order.id}/rating`, { stars: 5, comment: 'تحفة' }));
    const closed = await ok(cashier.post('/shifts/close', { countedCash: 50000 + half - 500 }));
    expect(closed.expectedCash).toBe(50000 + half);
    expect(closed.difference).toBe(-500);
    await ok(cashier.post('/shifts/open', { openingCash: 0 }));
  });

  it('auto-accepts later orders of a verified table but never the first', async () => {
    const g = await join(ctx, '3');
    await ok(g.post('/session/cart/items', { itemId: m.item('Cola').id, qty: 1 }));
    const first = await ok(g.post('/session/orders', { idempotencyKey: key() }));
    expect(first.status).toBe('PENDING');
    await ok(cashier.post(`/orders/${first.id}/accept`));
    await ok(g.post('/session/cart/items', { itemId: m.item('Cola').id, qty: 1 }));
    expect((await ok(g.post('/session/orders', { idempotencyKey: key() }))).status).toBe('ACCEPTED');
  });

  it('rejects missing required options, unknown items and sold out items', async () => {
    const g = await join(ctx, '4');
    await ok(g.post('/session/cart/items', { itemId: m.item('Baladi kofta').id, qty: 1 }), 422);
    await ok(g.post('/session/cart/items', { itemId: 'nope', qty: 1 }), 422);
    await ok(g.post('/session/cart/items', { itemId: m.item('Cola').id, qty: -1 }), 400);
    await ok(kitchen.post(`/items/${m.item('Cola').id}/availability`, { available: false }));
    await ok(g.post('/session/cart/items', { itemId: m.item('Cola').id, qty: 1 }), 422);
    await ok(kitchen.post(`/items/${m.item('Cola').id}/availability`, { available: true }));
  });

  it('creates exactly one order under concurrent retries', async () => {
    const body = { idempotencyKey: key(), type: 'TAKEAWAY', lines: [{ itemId: m.item('Cola').id, qty: 1 }] };
    const results = await Promise.all(Array.from({ length: 6 }, () => cashier.post('/orders', body)));
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
  });

  it('moves and merges tables, and waiter calls reach the floor', async () => {
    const a = await join(ctx, '5');
    const b = await join(ctx, '6');
    await ok(waiter.post('/orders', { idempotencyKey: key(), type: 'DINE_IN', tableId: a.table.id, lines: [{ itemId: m.item('Cola').id, qty: 1 }] }));
    await ok(waiter.post('/orders', { idempotencyKey: key(), type: 'DINE_IN', tableId: b.table.id, lines: [{ itemId: m.item('Cola').id, qty: 2 }] }));
    await ok(a.post('/session/calls', { type: 'BILL' }));
    await ok(a.post('/session/calls', { type: 'BILL' }));
    expect((await ok(waiter.get('/calls'))).filter((c: any) => c.tableLabel === '5')).toHaveLength(1);
    const merged = await ok(waiter.post(`/sessions/${a.sessionId}/move`, { toTableId: b.table.id }));
    expect(merged.sessionId).toBe(b.sessionId);
    const view = await ok(b.get('/session'));
    expect(view.orders).toHaveLength(2);
    await ok(waiter.post(`/sessions/${b.sessionId}/close`), 409);
  });

  it('lets a table split the bill through the demo gateway', async () => {
    const g = await join(ctx, '7');
    await ok(g.post('/session/cart/items', { itemId: m.item('Om Ali').id, qty: 2 }));
    const o = await ok(g.post('/session/orders', { idempotencyKey: key() }));
    await ok(g.post('/session/pay-demo', { idempotencyKey: key(), amount: 100 }), 422);
    await ok(cashier.post(`/orders/${o.id}/accept`));
    const k = key();
    const half = Math.ceil(o.total / 2);
    expect((await ok(g.post('/session/pay-demo', { idempotencyKey: k, amount: half }))).paid).toBe(half);
    expect((await ok(g.post('/session/pay-demo', { idempotencyKey: k, amount: half }))).paid).toBe(half);
  });
});

describe('delivery: order to settlement', () => {
  it('tracks, collects and settles cash', async () => {
    const zones = await ok(api(ctx).get('/public/restaurants/lamma/zones'));
    const zone = zones[0];
    const body = {
      idempotencyKey: key(), type: 'DELIVERY', zoneId: zone.id, customer: { name: 'أحمد', phone: '01012345678', address: 'شارع ٩، المعادي' },
      lines: [kofta()],
    };
    await ok(api(ctx).post('/public/restaurants/lamma/orders', { ...body, idempotencyKey: key(), lines: [{ itemId: m.item('Cola').id, qty: 1 }] }), 422);
    const placed = await ok(api(ctx).post('/public/restaurants/lamma/orders', body));
    expect(placed.order.deliveryFee).toBe(zone.fee);
    expect(placed.order.service).toBe(0);
    // A phone number is not proof of identity: another order on the same number keeps its own name and never reveals the stored one.
    const other = await ok(api(ctx).post('/public/restaurants/lamma/orders', {
      ...body, idempotencyKey: key(), customer: { ...body.customer, name: 'سارة' },
    }));
    expect(other.order.customerName).toBe('سارة');
    expect(placed.order.customerName).toBe('أحمد');
    const customer = api(ctx, placed.token);
    const id = placed.order.id;
    await ok(cashier.post(`/orders/${id}/accept`));
    await ok(kitchen.post(`/orders/${id}/kitchen`, { to: 'READY' }));
    await ok(cashier.post(`/orders/${id}/assign`, { driverId: driver.me.id }));
    expect((await ok(driver.get('/driver/orders'))).orders.map((o: any) => o.id)).toContain(id);
    expect((await ok(driver.post(`/orders/${id}/out`))).status).toBe('OUT_FOR_DELIVERY');
    expect((await ok(customer.get('/track'))).status).toBe('OUT_FOR_DELIVERY');
    const done = await ok(driver.post(`/orders/${id}/delivered`));
    expect(done.status).toBe('PAID');
    expect((await ok(driver.get('/driver/orders'))).unsettled).toBe(done.total);

    const before = (await ok(cashier.get('/shifts/current'))).shift.expectedCash;
    expect((await ok(cashier.post('/delivery/settle', { driverId: driver.me.id }))).amount).toBe(done.total);
    expect((await ok(cashier.get('/shifts/current'))).shift.expectedCash).toBe(before + done.total);
    await ok(cashier.post('/delivery/settle', { driverId: driver.me.id }), 409);
  });
});

describe('money controls, stock and alerts', () => {
  const takeaway = (lines: object[]) => cashier.post('/orders', { idempotencyKey: key(), type: 'TAKEAWAY', lines });

  it('discounts and refunds need permission and leave a trail', async () => {
    const o = await ok(takeaway([kofta()]));
    await ok(cashier.post(`/orders/${o.id}/discount`, { type: 'PERCENT', value: 1000, reason: 'زبون دائم' }), 403);
    const d = await ok(owner.post(`/orders/${o.id}/discount`, { type: 'PERCENT', value: 1000, reason: 'زبون دائم' }));
    expect(d.discount).toBe(5100);
    await ok(cashier.post(`/orders/${o.id}/payments`, { idempotencyKey: key(), amount: d.total, method: 'CASH' }));
    await ok(owner.post(`/orders/${o.id}/cancel`, { reason: 'غلط' }), 409);
    await ok(cashier.post(`/orders/${o.id}/refunds`, { amount: d.total, method: 'CASH', reason: 'غلط' }), 403);
    await ok(owner.post('/shifts/open', { openingCash: 0 }));
    await ok(owner.post(`/orders/${o.id}/refunds`, { amount: d.total, method: 'CASH', reason: 'غلط في الطلب' }));
    await ok(owner.post(`/orders/${o.id}/cancel`, { reason: 'غلط في الطلب' }));
    const actions = (await ok(owner.get('/admin/audit'))).map((a: any) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['order.discount', 'order.refund', 'order.cancel']));
  });

  it('applies coupons and the automatic offer', async () => {
    const q = (lines: object[], couponCode?: string) =>
      api(ctx).post('/public/restaurants/lamma/quote', { type: 'TAKEAWAY', lines, couponCode });
    expect((await ok(q([kofta()], 'ahlan10'))).discount).toBe(5100);
    expect((await ok(q([{ ...kofta(), qty: 4 }]))).discount).toBe(5000);
    await ok(q([{ itemId: m.item('Cola').id, qty: 1 }], 'AHLAN10'), 422);
  });

  it('consumes stock on accept and returns it when cancelled before cooking', async () => {
    const meat = async () => (await ok(owner.get('/admin/ingredients'))).find((i: any) => i.name === 'لحمة بقري').stockQty;
    const before = await meat();
    const o = await ok(takeaway([kofta()]));
    expect(await meat()).toBe(before - 500);
    await ok(cashier.post(`/orders/${o.id}/cancel`, { reason: 'الزبون مشي' }));
    expect(await meat()).toBe(before);
  });

  it('warns the manager about late orders once', async () => {
    const o = await ok(takeaway([kofta()]));
    const jobs = ctx.app.get(Jobs);
    await jobs.lateOrders(Date.now() + 16 * 60_000);
    await jobs.lateOrders(Date.now() + 17 * 60_000);
    const late = (await ok(owner.get('/notifications'))).filter((n: any) => n.kind === 'order.late' && n.params.number === o.number);
    expect(late).toHaveLength(1);
  });

  it('reports where the money went', async () => {
    const r = await ok(owner.get('/admin/reports'));
    expect(r.sales).toBeGreaterThan(0);
    expect(r.refunds).toBeGreaterThan(0);
    expect(r.cancelledCount).toBeGreaterThan(0);
    expect(r.ingredientCost).toBeGreaterThan(0);
    expect(r.topItems.length).toBeGreaterThan(0);
    await ok(owner.get('/admin/reports?from=2026-13-99'), 422);
  });

  it('suggests an order within budget and never vouches for allergens', async () => {
    const ask = (body: object) => ok(api(ctx).post('/public/restaurants/lamma/assistant', body));
    const r = await ask({ people: 3, budget: 80000, tastes: ['grilled'] });
    expect(r.source).toBe('rules');
    expect(r.picks.length).toBeGreaterThan(0);
    expect(r.total).toBeLessThanOrEqual(80000);
    expect((await ask({ people: 2, budget: 50000, question: 'عندي حساسية مكسرات' })).askWaiter).toBe(true);
  });
});

describe('admin', () => {
  it('manages the menu, images, tables and staff', async () => {
    const stations = await ok(owner.get('/stations'));
    const cat = await ok(owner.post('/admin/categories', { nameAr: 'جديد', nameEn: 'New' }));
    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(32)]);
    const upload = (buf: Buffer, name: string) =>
      request(ctx.app.getHttpServer()).post('/admin/assets').set('Authorization', `Bearer ${owner.token}`).attach('file', buf, name);
    await ok(upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'x.png'), 422);
    const up = await ok(upload(png, 'a.png'));
    const item = await ok(owner.post('/admin/items', { nameAr: 'صنف', nameEn: 'Thing', categoryId: cat.id, stationId: stations[0].id, price: 1000, imageId: up.id }));
    await ok(owner.put(`/admin/items/${item.id}`, { ...item, price: 1500 }));
    expect((await ok(owner.get('/admin/audit'))).some((a: any) => a.action === 'item.price')).toBe(true);
    await ok(owner.del(`/admin/categories/${cat.id}`), 409);

    const table = await ok(owner.post('/admin/tables', { label: '20', seats: 2 }));
    const before = (await ok(owner.get('/admin/tables'))).find((t: any) => t.id === table.id).qrToken;
    await ok(owner.post(`/admin/tables/${table.id}/rotate`));
    await ok(api(ctx).get(`/public/tables/${before}`), 404);

    const roles = await ok(owner.get('/admin/roles'));
    const waiterRole = roles.find((r: any) => r.key === 'WAITER');
    const u = await ok(owner.post('/admin/users', { name: 'علي', email: 'ali@lamma.demo', roleId: waiterRole.id, password: 'secret-pass-1' }));
    const ali = await ok(api(ctx).post('/auth/login', { email: 'ali@lamma.demo', password: 'secret-pass-1' }));
    await ok(owner.put(`/admin/users/${u.id}`, { name: 'علي', email: 'ali@lamma.demo', roleId: waiterRole.id, active: false }));
    await ok(api(ctx, ali.token).get('/auth/me'), 401);
    const stored = await ctx.db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(stored.passwordHash).toMatch(/^\$2/);
  });
});
