import type { Lang } from './enums';

/** All amounts in the system are integer piasters (1 EGP = 100). */
export function assertPiasters(n: number): number {
  if (!Number.isSafeInteger(n)) throw new Error(`Not an integer amount: ${n}`);
  return n;
}

export function formatMoney(piasters: number, lang: Lang = 'ar'): string {
  const sign = piasters < 0 ? '-' : '';
  const abs = Math.abs(piasters);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const num = `${sign}${whole.toLocaleString('en-US')}${frac ? '.' + String(frac).padStart(2, '0') : ''}`;
  return lang === 'ar' ? `${num} ج` : `EGP ${num}`;
}

/** "12.5" or "١٢٫٥" (user input in pounds) to piasters. Returns null when invalid. */
export function parsePounds(input: string): number | null {
  const s = input
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace('٫', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ''] = s.split('.');
  return Number(w) * 100 + Number(f.padEnd(2, '0'));
}

/** Split into `parts` integers that sum exactly to `total`. */
export function splitEvenly(total: number, parts: number): number[] {
  assertPiasters(total);
  if (!Number.isInteger(parts) || parts < 1) throw new Error('parts must be a positive integer');
  const base = Math.floor(total / parts);
  const rest = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < rest ? 1 : 0));
}

/** Distribute `total` proportionally to `weights`, summing exactly to `total`. */
export function splitProportionally(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return splitEvenly(total, Math.max(weights.length, 1));
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    out[i]! += 1;
    left -= 1;
  }
  return out;
}
