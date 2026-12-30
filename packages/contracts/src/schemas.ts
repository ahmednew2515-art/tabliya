import { z } from 'zod';
import { CALL_TYPES, COURSES, ITEM_TAGS, ORDER_TYPES, PAYMENT_METHODS, UNITS } from './enums';
import { PERMISSIONS } from './permissions';

const id = z.string().min(1).max(40);
const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) => z.string().trim().max(max).optional();
export const piasters = z.number().int().min(0).max(100_000_000);
export const idempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
export const phone = z.string().trim().regex(/^\+?\d{8,15}$/, 'Invalid phone number');

export const loginInput = z.object({ email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(1).max(100) });

export const lineInput = z.object({
  itemId: id,
  qty: z.number().int().min(1).max(50),
  modifierIds: z.array(id).max(30).default([]),
  note: optText(200),
});
export type LineInput = z.input<typeof lineInput>;
const lines = z.array(lineInput).min(1).max(60);

export const joinTableInput = z.object({ guestName: optText(30), guestId: z.string().max(40).optional() });
export const cartAddInput = lineInput;
export const cartUpdateInput = z.object({ qty: z.number().int().min(0).max(50) });
export const tableOrderInput = z.object({ idempotencyKey, note: optText(300), couponCode: optText(30) });

export const onlineOrderInput = z
  .object({
    idempotencyKey,
    type: z.enum(['TAKEAWAY', 'DELIVERY']),
    customer: z.object({ name: text(60), phone, address: optText(250) }),
    zoneId: id.optional(),
    lines,
    note: optText(300),
    couponCode: optText(30),
    kiosk: z.boolean().optional(),
  })
  .refine((v) => v.type !== 'DELIVERY' || (!!v.zoneId && !!v.customer.address), {
    message: 'Delivery needs a zone and an address',
    path: ['zoneId'],
  });
export type OnlineOrderInput = z.input<typeof onlineOrderInput>;

export const quoteInput = z.object({
  type: z.enum(ORDER_TYPES), lines, zoneId: id.optional(), couponCode: optText(30),
});

export const staffOrderInput = z
  .object({
    idempotencyKey,
    type: z.enum(ORDER_TYPES),
    tableId: id.optional(),
    customer: z.object({ name: text(60), phone, address: optText(250) }).optional(),
    zoneId: id.optional(),
    lines,
    note: optText(300),
  })
  .refine((v) => v.type !== 'DINE_IN' || !!v.tableId, { message: 'Dine-in needs a table', path: ['tableId'] })
  .refine((v) => v.type !== 'DELIVERY' || (!!v.zoneId && !!v.customer?.address), {
    message: 'Delivery needs a customer, zone and address', path: ['customer'],
  });
export type StaffOrderInput = z.input<typeof staffOrderInput>;

export const reasonInput = z.object({ reason: text(200) });
export const discountInput = z.object({
  type: z.enum(['PERCENT', 'FIXED']), value: z.number().int().min(0).max(100_000_000), reason: text(200),
}).refine((d) => d.type !== 'PERCENT' || d.value <= 10_000, { message: 'Percent is in basis points, max 10000' });
export const paymentInput = z.object({ idempotencyKey, amount: piasters.min(1), method: z.enum(PAYMENT_METHODS) });
export const refundInput = z.object({ amount: piasters.min(1), method: z.enum(PAYMENT_METHODS), reason: text(200) });
export const demoPayInput = z.object({ idempotencyKey, amount: piasters.min(1) });
export const kitchenInput = z.object({ to: z.enum(['PREPARING', 'READY']), stationId: id.optional() });
export const assignDriverInput = z.object({ driverId: id });
export const openShiftInput = z.object({ openingCash: piasters });
export const closeShiftInput = z.object({ countedCash: piasters, note: optText(200) });
export const settleInput = z.object({ driverId: id });
export const moveTableInput = z.object({ toTableId: id });
export const callInput = z.object({ type: z.enum(CALL_TYPES) });
export const ratingInput = z.object({ stars: z.number().int().min(1).max(5), comment: optText(300) });
export const soldOutInput = z.object({ available: z.boolean() });
export const pushInput = z.object({
  endpoint: z.string().url().max(600),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
  lang: z.enum(['ar', 'en']).default('ar'),
});
export const assistantInput = z.object({
  people: z.number().int().min(1).max(20),
  budget: piasters.min(1000),
  tastes: z.array(z.enum(ITEM_TAGS)).max(6).default([]),
  question: optText(300),
});
export type AssistantInput = z.input<typeof assistantInput>;

// ---- admin ----
const name = { nameAr: text(80), nameEn: text(80) };
export const categoryInput = z.object({ ...name, sort: z.number().int().min(0).max(999).default(0), active: z.boolean().default(true) });
export const itemInput = z.object({
  ...name,
  categoryId: id,
  stationId: id,
  descAr: z.string().trim().max(300).default(''),
  descEn: z.string().trim().max(300).default(''),
  price: piasters,
  imageId: id.nullable().optional(),
  tags: z.array(z.enum(ITEM_TAGS)).max(8).default([]),
  course: z.enum(COURSES).default('MAIN'),
  sort: z.number().int().min(0).max(999).default(0),
  active: z.boolean().default(true),
  available: z.boolean().default(true),
  modifierGroups: z
    .array(
      z.object({
        ...name,
        minSelect: z.number().int().min(0).max(10),
        maxSelect: z.number().int().min(1).max(10),
        modifiers: z.array(z.object({ ...name, price: piasters })).min(1).max(20),
      }).refine((g) => g.minSelect <= g.maxSelect && g.minSelect <= g.modifiers.length, { message: 'Invalid min/max selection' }),
    )
    .max(8)
    .default([]),
});
export const tableInput = z.object({
  label: text(20), seats: z.number().int().min(1).max(40), area: z.string().trim().max(40).default(''),
  waiterId: id.nullable().optional(), active: z.boolean().default(true),
});
export const userInput = z.object({
  name: text(60), email: z.string().trim().toLowerCase().email().max(120), phone: phone.optional().or(z.literal('')),
  roleId: id, stationId: id.nullable().optional(), active: z.boolean().default(true),
  password: z.string().min(8).max(100).optional().or(z.literal('')),
});
export const roleInput = z.object({ permissions: z.array(z.enum(PERMISSIONS)) });
export const stationInput = z.object({ ...name });
export const zoneInput = z.object({
  ...name, fee: piasters, minOrder: piasters.default(0), etaMin: z.number().int().min(5).max(240).default(45), active: z.boolean().default(true),
});
export const ingredientInput = z.object({
  name: text(60), unit: z.enum(UNITS), lowAt: z.number().int().min(0).max(10_000_000).default(0),
  unitCost: piasters.default(0),
});
export const stockInput = z.object({
  type: z.enum(['PURCHASE', 'WASTE', 'ADJUST']), qty: z.number().int().min(-10_000_000).max(10_000_000), note: optText(200),
});
export const recipeInput = z.object({
  lines: z.array(z.object({ ingredientId: id, qty: z.number().int().min(1).max(1_000_000) })).max(40),
});
export const couponInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,20}$/),
  ...name,
  type: z.enum(['PERCENT', 'FIXED']),
  value: z.number().int().min(1).max(100_000_000),
  minSubtotal: piasters.default(0),
  maxUses: z.number().int().min(1).max(1_000_000).nullable().optional(),
  autoApply: z.boolean().default(false),
  active: z.boolean().default(true),
  endsAt: z.string().datetime().nullable().optional(),
}).refine((c) => c.type !== 'PERCENT' || c.value <= 10_000, { message: 'Percent is in basis points', path: ['value'] });
export const settingsInput = z.object({
  ...name, phone: z.string().trim().max(20).default(''),
  serviceBps: z.number().int().min(0).max(3000),
  vatBps: z.number().int().min(0).max(3000),
  lateAfterMin: z.number().int().min(1).max(240),
  autoAcceptVerified: z.boolean(),
  cancelAlertCount: z.number().int().min(1).max(100),
});
