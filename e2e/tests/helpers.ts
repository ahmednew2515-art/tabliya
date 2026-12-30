import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

export const API = 'http://localhost:4100';
export const PASSWORD = process.env.DEMO_PASSWORD ?? 'tabliya123';
export const MOBILE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
export const DESKTOP: BrowserContextOptions = { viewport: { width: 1366, height: 860 } };

export async function api<T>(path: string, token?: string, body?: unknown, method = body ? 'POST' : 'GET'): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const tokenFor = async (role: string) =>
  (await api<{ token: string }>('/auth/login', undefined, { email: `${role}@lamma.demo`, password: PASSWORD })).token;

/** A fresh table per run, so earlier runs can never leave it occupied. */
export async function newTable() {
  const owner = await tokenFor('owner');
  const label = `T${Date.now().toString(36).slice(-5).toUpperCase()}`;
  await api('/admin/tables', owner, { label, seats: 4, area: 'e2e' });
  const tables = await api<Array<{ label: string; qrToken: string }>>('/admin/tables', owner);
  return { label, qrToken: tables.find((t) => t.label === label)!.qrToken };
}

export async function open(browser: Browser, baseURL: string, path: string, options: BrowserContextOptions = DESKTOP) {
  const context = await browser.newContext({ ...options, baseURL, locale: 'ar-EG' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(path);
  return { page, context, errors };
}

/** Signs in through the real login form and waits for the role's home screen. */
export async function staff(browser: Browser, baseURL: string, role: string, path: RegExp, options = DESKTOP) {
  const s = await open(browser, baseURL, '/login', options);
  await s.page.getByTestId('login-email').fill(`${role}@lamma.demo`);
  await s.page.getByTestId('login-password').fill(PASSWORD);
  await s.page.getByTestId('login-submit').click();
  await s.page.waitForURL(path);
  return s;
}

export async function addDish(page: Page, nameEn: string, options: string[] = []) {
  await page.getByTestId(`menu-item-${nameEn}`).click();
  for (const option of options) await page.getByRole('dialog').getByRole('button', { name: option }).click();
  await page.getByTestId('item-add').click();
  await expect(page.getByTestId('item-add')).toBeHidden();
}

export const status = (page: Page, value: string) => expect(page.locator(`[data-testid=order-status][data-status=${value}]`)).toBeVisible();

export async function ensureShift(cashier: Page) {
  await cashier.getByTestId('shift-button').click();
  const opening = cashier.getByTestId('opening-cash');
  const counted = cashier.getByTestId('counted-cash');
  await expect(opening.or(counted)).toBeVisible();
  if (await opening.isVisible()) {
    await opening.fill('500');
    await cashier.getByTestId('open-shift').click();
    await expect(counted).toBeVisible();
  }
  await cashier.keyboard.press('Escape');
  await expect(cashier.getByRole('dialog')).toBeHidden();
}
