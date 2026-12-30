import { describe, expect, it } from 'vitest';
import {
  ORDER_STATUSES, ORDER_TYPES, assertTransition, canTransition, computeBill, formatMoney, notificationText,
  onlineOrderInput, parsePounds, splitEvenly, splitProportionally, uid,
} from './index';

describe('money', () => {
  it('parses pounds into piasters, including Arabic digits', () => {
    expect(parsePounds('12.5')).toBe(1250);
    expect(parsePounds('١٢٫٠٥')).toBe(1205);
    expect(parsePounds('1.234')).toBeNull();
    expect(parsePounds('-3')).toBeNull();
  });
  it('formats', () => {
    expect(formatMoney(31000)).toBe('310 ج');
    expect(formatMoney(-1205, 'en')).toBe('EGP -12.05');
  });
  it('splits without losing a piaster', () => {
    expect(splitEvenly(100, 3)).toEqual([34, 33, 33]);
    const parts = splitProportionally(10001, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b)).toBe(10001);
    expect(splitProportionally(10, [0, 0])).toEqual([5, 5]);
  });
});

describe('billing', () => {
  const lines = [{ unitPrice: 10000, modifiersPrice: 1500, qty: 2 }, { unitPrice: 2500, modifiersPrice: 0, qty: 1 }];
  const settings = { serviceBps: 1200, vatBps: 1400 };
  it('computes dine-in service and VAT', () => {
    const b = computeBill({ lines, type: 'DINE_IN', settings });
    expect(b).toEqual({ subtotal: 25500, discount: 0, service: 3060, vat: 3998, deliveryFee: 0, total: 32558 });
  });
  it('adds delivery fee, no service, and caps discounts', () => {
    const b = computeBill({ lines, type: 'DELIVERY', settings, deliveryFee: 3000, discount: { type: 'FIXED', value: 999999 } });
    expect(b).toEqual({ subtotal: 25500, discount: 25500, service: 0, vat: 0, deliveryFee: 3000, total: 3000 });
  });
  it('applies percentage discounts in basis points', () => {
    expect(computeBill({ lines, type: 'TAKEAWAY', settings, discount: { type: 'PERCENT', value: 1000 } }).discount).toBe(2550);
  });
  it('rejects fractional quantities and prices', () => {
    expect(() => computeBill({ lines: [{ unitPrice: 1, modifiersPrice: 0, qty: 1.5 }], type: 'TAKEAWAY', settings })).toThrow();
    expect(() => computeBill({ lines: [{ unitPrice: 1.5, modifiersPrice: 0, qty: 1 }], type: 'TAKEAWAY', settings })).toThrow();
  });
});

describe('order state machine', () => {
  it('allows the dine-in and delivery paths', () => {
    for (const [a, b] of [['PENDING', 'ACCEPTED'], ['ACCEPTED', 'PREPARING'], ['PREPARING', 'READY'], ['READY', 'SERVED'], ['SERVED', 'PAID']] as const)
      expect(canTransition(a, b, 'DINE_IN')).toBe(true);
    expect(canTransition('READY', 'OUT_FOR_DELIVERY', 'DELIVERY')).toBe(true);
    expect(canTransition('OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY')).toBe(true);
    expect(canTransition('DELIVERED', 'PAID', 'DELIVERY')).toBe(true);
  });
  it('rejects shortcuts and wrong order types', () => {
    expect(() => assertTransition('PENDING', 'READY', 'DINE_IN')).toThrow();
    expect(canTransition('READY', 'SERVED', 'DELIVERY')).toBe(false);
    expect(canTransition('READY', 'OUT_FOR_DELIVERY', 'DINE_IN')).toBe(false);
  });
  it('has no way out of final states', () => {
    for (const from of ['PAID', 'REJECTED', 'CANCELLED'] as const)
      for (const to of ORDER_STATUSES) for (const t of ORDER_TYPES) expect(canTransition(from, to, t)).toBe(false);
  });
});

describe('inputs and texts', () => {
  it('requires zone and address for delivery', () => {
    const base = { idempotencyKey: uid(), customer: { name: 'منى', phone: '01000000000' }, lines: [{ itemId: 'x', qty: 1 }] };
    expect(onlineOrderInput.safeParse({ ...base, type: 'DELIVERY' }).success).toBe(false);
    expect(onlineOrderInput.safeParse({ ...base, type: 'TAKEAWAY' }).success).toBe(true);
  });
  it('renders the new-order notification', () => {
    expect(notificationText('order.new', { table: '6', count: 3, total: 31000 }, 'ar')).toBe('طلب جديد من ترابيزة 6 · 3 أصناف · 310 ج');
  });
});
