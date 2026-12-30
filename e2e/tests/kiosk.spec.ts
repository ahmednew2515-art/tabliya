import { expect, test } from '@playwright/test';
import { api, tokenFor } from './helpers';

// Only the "saree3" design ships a self-order screen.
test('kiosk: one-tap add, combo strip, checkout and a number for the counter', async ({ page }, info) => {
  test.skip(info.project.name !== 'saree3', 'kiosk is a saree3 screen');
  await page.setViewportSize({ width: 1080, height: 1500 });
  const shot = async (name: string) => {
    if (!process.env.SCREENSHOTS) return;
    await page.waitForTimeout(600);
    await page.screenshot({ path: `screenshots/saree3/kiosk-${name}.png` });
  };
  await page.goto('/kiosk/lamma');
  await expect(page.getByTestId('kiosk-start')).toBeVisible();
  await shot('1-start');
  await page.getByTestId('kiosk-start').click();
  await page.getByTestId('combo-Lamma combo').click();
  await page.getByTestId('quick-Lentil soup').click();
  await shot('2-menu');
  await page.getByTestId('open-cart').click();
  const phone = `011${String(Date.now()).slice(-8)}`;
  await page.getByTestId('name').fill('Kiosk guest');
  await page.getByTestId('phone').fill(phone);
  await shot('3-checkout');
  await page.getByTestId('place-order').click();
  const number = await page.getByTestId('kiosk-number').innerText();
  await shot('4-number');

  const orders = await api<Array<{ number: number; customerPhone: string | null; type: string }>>('/orders', await tokenFor('cashier'));
  expect(orders.find((o) => String(o.number) === number)).toMatchObject({ customerPhone: phone, type: 'TAKEAWAY' });
});
