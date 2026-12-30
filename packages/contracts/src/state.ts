import type { OrderStatus, OrderType } from './enums';
import type { Permission } from './permissions';

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['ACCEPTED', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  SERVED: ['PAID'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: ['PAID'],
  PAID: [],
  REJECTED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus, type: OrderType): boolean {
  if (!TRANSITIONS[from].includes(to)) return false;
  if (to === 'OUT_FOR_DELIVERY') return type === 'DELIVERY';
  if (to === 'SERVED') return type !== 'DELIVERY';
  return true;
}

export function nextStatuses(from: OrderStatus, type: OrderType): OrderStatus[] {
  return TRANSITIONS[from].filter((to) => canTransition(from, to, type));
}

export class InvalidTransitionError extends Error {
  constructor(readonly from: OrderStatus, readonly to: OrderStatus, readonly type: OrderType) {
    super(`Transition ${from} -> ${to} is not allowed for ${type}`);
  }
}

export function assertTransition(from: OrderStatus, to: OrderStatus, type: OrderType): void {
  if (!canTransition(from, to, type)) throw new InvalidTransitionError(from, to, type);
}

/** Any one of these permissions lets a staff member move an order to the status. */
export const TRANSITION_PERMISSIONS: Record<OrderStatus, Permission[]> = {
  PENDING: [],
  ACCEPTED: ['orders.accept'],
  REJECTED: ['orders.accept'],
  PREPARING: ['kitchen.use'],
  READY: ['kitchen.use'],
  SERVED: ['floor.use', 'payments.take'],
  OUT_FOR_DELIVERY: ['delivery.drive', 'delivery.manage'],
  DELIVERED: ['delivery.drive', 'delivery.manage'],
  PAID: ['payments.take'],
  CANCELLED: ['orders.cancel'],
};

export const FINAL_STATUSES: OrderStatus[] = ['PAID', 'REJECTED', 'CANCELLED'];
export const KITCHEN_STATUSES: OrderStatus[] = ['ACCEPTED', 'PREPARING', 'READY'];
export const isOpenOrder = (s: OrderStatus) => !FINAL_STATUSES.includes(s);
