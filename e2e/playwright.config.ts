import { defineConfig } from '@playwright/test';

/** Every app runs the same journeys against the same API. Pick some with APPS=baladi,layali */
const ALL = [
  { name: 'baladi', port: 3001 },
  { name: 'layali', port: 3002 },
  { name: 'saree3', port: 3003 },
];
const apps = ALL.filter((a) => !process.env.APPS || process.env.APPS.split(',').includes(a.name));
const API = 'http://localhost:4100';
const database = process.env.E2E_DATABASE_URL ?? 'postgresql://tabliya:tabliya@localhost:5432/tabliya_e2e';

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // The journeys share one restaurant (and its cash drawer), so they run one at a time.
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: { screenshot: 'only-on-failure' },
  projects: apps.map((a) => ({ name: a.name, use: { baseURL: `http://localhost:${a.port}` } })),
  webServer: [
    {
      command: 'pnpm --filter @tabliya/api start:prod',
      url: `${API}/health`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: {
        DATABASE_URL: database, PORT: '4100', SEED_DEMO: 'true', DEMO_MODE: 'true', JWT_SECRET: 'e2e-secret-e2e-secret',
        THROTTLE_MULTIPLIER: '50', CORS_ORIGINS: apps.map((a) => `http://localhost:${a.port}`).join(','),
      },
    },
    ...apps.map((a) => ({
      command: `pnpm --filter @tabliya/web-${a.name} start`,
      url: `http://localhost:${a.port}/login`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: { API_URL: API, PUBLIC_WEB_URL: `http://localhost:${a.port}` },
    })),
  ],
});
