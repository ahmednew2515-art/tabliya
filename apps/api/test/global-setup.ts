import { execSync } from 'node:child_process';

export const TEST_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://tabliya:tabliya@localhost:5432/tabliya_test';

export default function setup() {
  // Tests empty every table, so refuse anything that is not clearly a test database.
  if (!new URL(TEST_URL).pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must point to a database ending in _test');
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_URL }, stdio: 'pipe',
  });
}
