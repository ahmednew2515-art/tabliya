import { expect, test } from '@playwright/test';
import { MOBILE, addDish, ensureShift, open, staff, status } from './helpers';

test('delivery: online order → cashier → kitchen → driver → tracking and cash settlement', async ({ browser, baseURL }) => {
  const url = baseURL!;
  const name = `زبون ${Date.now().toString(36).slice(-5)}`;
  const cashier = await staff(browser, url, 'cashier', /\/cashier/);
  const kitchen = await staff(browser, url, 'kitchen', /\/kitchen/);
  const driver = await staff(browser, url, 'driver', /\/driver/, MOBILE);
  await ensureShift(cashier.page);

  const guest = await open(browser, url, '/r/lamma', MOBILE);
  await addDish(guest.page, 'Lentil soup');
  await addDish(guest.page, 'Vermicelli rice');
  await guest.page.getByTestId('open-cart').click();
  await guest.page.getByTestId('name').fill(name);
  await guest.page.getByTestId('phone').fill(`010${String(Date.now()).slice(-8)}`);
  await guest.page.getByTestId('zone-select').selectOption({ index: 1 });
  await guest.page.getByTestId('address').fill('١٢ شارع ٩، الدور التالت');
  // 70 EGP is under the area's minimum: the page says so instead of letting the order fail.
  await expect(guest.page.getByTestId('below-min')).toBeVisible();
  await expect(guest.page.getByTestId('place-order')).toBeDisabled();
  const more = guest.page.getByRole('dialog').getByRole('button', { name: '+' }).first();
  await more.click();
  await more.click();
  await expect(guest.page.getByTestId('below-min')).toBeHidden();
  await guest.page.getByTestId('place-order').click();
  await guest.page.waitForURL(/\/o\//);
  await status(guest.page, 'PENDING');

  const card = cashier.page.getByTestId('order-card').filter({ hasText: name });
  await expect(card).toBeVisible();
  const number = await card.getAttribute('data-number');
  await card.getByTestId('accept').click();
  await status(guest.page, 'ACCEPTED');

  const ticket = kitchen.page.locator(`[data-testid=ticket][data-number="${number}"]`);
  await ticket.getByTestId('start').click();
  await status(guest.page, 'PREPARING');
  await ticket.getByTestId('ready').click();
  await status(guest.page, 'READY');

  const delivery = driver.page.locator(`[data-testid=delivery-card][data-number="${number}"]`);
  await delivery.getByTestId('out').click();
  await status(guest.page, 'OUT_FOR_DELIVERY');
  await delivery.getByTestId('delivered').click();
  // The driver collects the cash, so the order closes as paid.
  await status(guest.page, 'PAID');
  await expect(driver.page.getByTestId('cash-on-you')).not.toHaveText(/^0\s/);

  await cashier.page.getByRole('button', { name: 'المناديب' }).click();
  await cashier.page.getByRole('dialog').getByRole('button', { name: 'استلم فلوسه' }).click();
  await expect(cashier.page.getByTestId('toast').filter({ hasText: 'اتحفظ' })).toBeVisible();

  for (const s of [cashier, kitchen, driver, guest]) {
    expect(s.errors).toEqual([]);
    await s.context.close();
  }
});
