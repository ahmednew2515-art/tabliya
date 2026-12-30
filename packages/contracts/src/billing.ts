import { assertPiasters } from './money';
import type { OrderType } from './enums';

export interface BillLine { unitPrice: number; modifiersPrice: number; qty: number }
export interface Discount { type: 'PERCENT' | 'FIXED'; value: number }
export interface BillSettings { serviceBps: number; vatBps: number }
export interface Bill {
  subtotal: number; discount: number; service: number; vat: number; deliveryFee: number; total: number;
}

export function lineTotal(l: BillLine): number {
  if (!Number.isInteger(l.qty) || l.qty < 1) throw new Error('qty must be a positive integer');
  return assertPiasters((l.unitPrice + l.modifiersPrice) * l.qty);
}

/** PERCENT discounts are in basis points (1000 = 10%). A discount never exceeds the subtotal. */
export function discountAmount(subtotal: number, d?: Discount | null): number {
  if (!d) return 0;
  const raw = d.type === 'PERCENT' ? Math.round((subtotal * d.value) / 10_000) : d.value;
  return Math.min(Math.max(raw, 0), subtotal);
}

/**
 * The only place a bill is computed. Service applies to dine-in only, on the discounted subtotal;
 * VAT applies to the discounted subtotal plus service; delivery fee is added untaxed.
 */
export function computeBill(input: {
  lines: BillLine[];
  type: OrderType;
  settings: BillSettings;
  discount?: Discount | null;
  deliveryFee?: number;
}): Bill {
  const subtotal = input.lines.reduce((sum, l) => sum + lineTotal(l), 0);
  const discount = discountAmount(subtotal, input.discount);
  const net = subtotal - discount;
  const service = input.type === 'DINE_IN' ? Math.round((net * input.settings.serviceBps) / 10_000) : 0;
  const vat = Math.round(((net + service) * input.settings.vatBps) / 10_000);
  const deliveryFee = input.type === 'DELIVERY' ? assertPiasters(input.deliveryFee ?? 0) : 0;
  return { subtotal, discount, service, vat, deliveryFee, total: net + service + vat + deliveryFee };
}
