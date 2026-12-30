export const ORDER_STATUSES = [
  'PENDING', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'PAID', 'REJECTED', 'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_TYPES = ['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_SOURCES = ['QR', 'ONLINE', 'KIOSK', 'POS', 'WAITER'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export type ItemStatus = 'QUEUED' | 'PREPARING' | 'READY';

export const PAYMENT_METHODS = ['CASH', 'CARD', 'WALLET', 'ONLINE_DEMO'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const CALL_TYPES = ['WAITER', 'BILL'] as const;
export type CallType = (typeof CALL_TYPES)[number];

export const UNITS = ['G', 'ML', 'PCS'] as const;
export type Unit = (typeof UNITS)[number];

export const COURSES = ['MAIN', 'SIDE', 'DRINK', 'DESSERT'] as const;
export type Course = (typeof COURSES)[number];

export const ITEM_TAGS = ['spicy', 'vegetarian', 'grilled', 'sweet', 'cold', 'hot', 'light', 'heavy', 'popular', 'combo', 'new'] as const;
export type ItemTag = (typeof ITEM_TAGS)[number];

export type Lang = 'ar' | 'en';
