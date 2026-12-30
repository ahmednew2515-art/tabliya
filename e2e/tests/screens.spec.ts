import { expect, test, type Page } from '@playwright/test';
import { DESKTOP, MOBILE, api, newTable, open, staff, tokenFor } from './helpers';

/** Screenshots of every screen, for a person to review. Run with: pnpm --filter @tabliya/e2e screens */
test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1');

async function liveOrders() {
  const cashier = await tokenFor('cashier');
  const menu = await api<{ items: Array<{ id: string; nameEn: string }> }>('/staff/menu', cashier);
  const id = (n: string) => menu.items.find((i) => i.nameEn === n)!.id;
  const table = await newTable();
  const tables = await api<Array<{ id: string; label: string }>>('/admin/tables', await tokenFor('owner'));
  const tableId = tables.find((t) => t.label === table.label)!.id;
  const make = (extra: object) => api<{ id: string }>('/orders', cashier, {
    idempotencyKey: `shot-${Math.random().toString(36).slice(2, 14)}`, type: 'DINE_IN', tableId,
    lines: [{ itemId: id('Lentil soup'), qty: 2 }, { itemId: id('Vermicelli rice'), qty: 1 }, { itemId: id('Molokhia'), qty: 1, note: 'من غير توم' }], ...extra,
  });
  await make({});
  const second = await make({});
  await api(`/orders/${second.id}/kitchen`, await tokenFor('kitchen'), { to: 'PREPARING' });
  const third = await make({});
  const kitchen = await tokenFor('kitchen');
  await api(`/orders/${third.id}/kitchen`, kitchen, { to: 'PREPARING' });
  await api(`/orders/${third.id}/kitchen`, kitchen, { to: 'READY' });
  return table;
}

for (const [size, device] of [['mobile', MOBILE], ['desktop', DESKTOP]] as const) {
  test(`screens: ${size}`, async ({ browser, baseURL }, info) => {
    test.setTimeout(240_000);
    const url = baseURL!;
    const shot = async (page: Page, name: string) => {
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(600);
      await page.screenshot({ path: `screenshots/${info.project.name}/${size}-${name}.png` });
    };
    const table = await liveOrders();

    const anon = await open(browser, url, '/', device);
    await shot(anon.page, '01-home');
    await anon.page.goto('/login');
    await shot(anon.page, '02-login');

    const guest = await open(browser, url, `/t/${table.qrToken}`, device);
    await expect(guest.page.getByTestId('menu-item-Baladi kofta')).toBeVisible();
    await shot(guest.page, '03-table-menu');
    await guest.page.getByTestId('menu-item-Baladi kofta').click();
    await shot(guest.page, '04-item');
    await guest.page.getByTestId('item-add').isDisabled();
    await guest.page.getByRole('dialog').getByRole('button', { name: 'ربع كيلو' }).click();
    await guest.page.getByTestId('item-add').click();
    await guest.page.getByTestId('open-cart').click();
    await shot(guest.page, '05-cart');
    await guest.page.keyboard.press('Escape');
    await guest.page.getByTestId('open-orders').click();
    await shot(guest.page, '06-my-orders');

    const online = await open(browser, url, '/r/lamma', device);
    await expect(online.page.getByTestId('menu-item-Lentil soup')).toBeVisible();
    await shot(online.page, '07-delivery-menu');

    for (const [role, path, name] of [
      ['cashier', /\/cashier/, '08-cashier'], ['kitchen', /\/kitchen/, '09-kitchen'], ['waiter', /\/waiter/, '10-waiter'],
      ['driver', /\/driver/, '11-driver'], ['owner', /\/admin/, '12-admin-reports'],
    ] as const) {
      const s = await staff(browser, url, role, path, device);
      await shot(s.page, name);
      if (role === 'owner') {
        await s.page.screenshot({ path: `screenshots/${info.project.name}/${size}-13-admin-reports-full.png`, fullPage: true });
        await s.page.getByTestId('tab-menu').click();
        await shot(s.page, '14-admin-menu');
        await s.page.getByTestId('edit-Baladi kofta').click();
        await shot(s.page, '15-admin-item');
        await s.page.keyboard.press('Escape');
        await s.page.getByTestId('tab-tables').click();
        await s.page.getByTestId(`qr-${table.label}`).scrollIntoViewIfNeeded();
        await shot(s.page, '16-admin-qr');
      }
      expect(s.errors).toEqual([]);
      await s.context.close();
    }
  });
}
