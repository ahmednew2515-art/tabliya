import { expect, test } from '@playwright/test';
import { MOBILE, addDish, ensureShift, newTable, open, staff, status } from './helpers';

test('dine-in: QR order → cashier → kitchen → waiter → payment, live on four screens', async ({ browser, baseURL }) => {
  const table = await newTable();
  const url = baseURL!;
  const cashier = await staff(browser, url, 'cashier', /\/cashier/);
  const kitchen = await staff(browser, url, 'kitchen', /\/kitchen/);
  const waiter = await staff(browser, url, 'waiter', /\/waiter/, MOBILE);
  await ensureShift(cashier.page);

  const guest = await open(browser, url, `/t/${table.qrToken}`, MOBILE);
  await addDish(guest.page, 'Baladi kofta', ['نص كيلو', 'طحينة']);
  await addDish(guest.page, 'Lentil soup');
  await guest.page.getByTestId('open-cart').click();
  await guest.page.getByTestId('send-order').click();
  await status(guest.page, 'PENDING');

  // The cashier hears about it without reloading.
  const card = cashier.page.getByTestId('order-card').filter({ hasText: `ترابيزة ${table.label}` });
  await expect(card).toBeVisible();
  await expect(cashier.page.getByTestId('toast').filter({ hasText: table.label })).toBeVisible();
  const number = await card.getAttribute('data-number');
  // A new table's first order waits for the cashier: the kitchen must not see it yet.
  const ticket = kitchen.page.locator(`[data-testid=ticket][data-number="${number}"]`);
  await expect(ticket).toHaveCount(0);
  await card.getByTestId('accept').click();
  await status(guest.page, 'ACCEPTED');

  await ticket.getByTestId('start').click();
  await status(guest.page, 'PREPARING');
  await ticket.getByTestId('ready').click();
  await status(guest.page, 'READY');

  const ready = waiter.page.locator(`[data-testid=ready-order][data-number="${number}"]`);
  await expect(ready).toBeVisible();
  await ready.getByTestId('serve').click();
  await status(guest.page, 'SERVED');

  await guest.page.getByTestId('ask-bill').click();
  const call = waiter.page.getByTestId('call').filter({ hasText: table.label });
  await expect(call).toBeVisible();
  await call.getByTestId('call-done').click();
  await expect(call).toHaveCount(0);

  await card.getByTestId('pay').click();
  await cashier.page.getByTestId('confirm').click();
  await status(guest.page, 'PAID');
  await expect(card).toHaveCount(0);

  for (const s of [cashier, kitchen, waiter, guest]) {
    expect(s.errors).toEqual([]);
    await s.context.close();
  }
});
