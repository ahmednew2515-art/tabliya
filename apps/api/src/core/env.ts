const prod = process.env.NODE_ENV === 'production';

function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 16) return s;
  if (prod) throw new Error('JWT_SECRET (16+ chars) is required in production');
  return 'dev-only-secret-not-for-production';
}

export const env = {
  get port() { return Number(process.env.PORT ?? 4000); },
  get jwtSecret() { return jwtSecret(); },
  get corsOrigins() { return (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean); },
  get local() { return process.env.TABLIYA_MODE === 'local'; },
  get demo() { return process.env.DEMO_MODE === 'true'; },
  get throttleMultiplier() { return Number(process.env.THROTTLE_MULTIPLIER ?? 1); },
  get trustProxy() { return Number(process.env.TRUST_PROXY ?? 0); },
};
