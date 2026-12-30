import type { CallType, Course, ItemStatus, ItemTag, OrderSource, OrderStatus, OrderType, PaymentMethod, Unit } from './enums';
import type { Permission } from './permissions';
import type { NotificationKind, NotificationParams } from './notifications';

export interface Named { nameAr: string; nameEn: string }

export interface Modifier extends Named { id: string; price: number; available: boolean }
export interface ModifierGroup extends Named { id: string; minSelect: number; maxSelect: number; modifiers: Modifier[] }
export interface MenuItem extends Named {
  id: string; categoryId: string; stationId: string; descAr: string; descEn: string; price: number;
  imageId: string | null; tags: ItemTag[]; course: Course; sort: number; available: boolean; active: boolean;
  modifierGroups: ModifierGroup[];
}
export interface Category extends Named { id: string; sort: number; active: boolean }
export interface RestaurantPublic extends Named {
  id: string; slug: string; phone: string; serviceBps: number; vatBps: number;
}
export interface Zone extends Named { id: string; fee: number; minOrder: number; etaMin: number; active: boolean }
export interface Station extends Named { id: string }
export interface Menu { restaurant: RestaurantPublic; categories: Category[]; items: MenuItem[] }

export interface CartLine {
  id: string; itemId: string; qty: number; modifierIds: string[]; note: string; guestId: string; guestName: string;
  unitPrice: number; modifiersPrice: number; total: number; nameAr: string; nameEn: string; available: boolean;
}
export interface Cart { lines: CartLine[]; subtotal: number; service: number; vat: number; total: number }

export interface OrderItemView extends Named {
  id: string; itemId: string; qty: number; unitPrice: number; modifiersPrice: number; lineTotal: number;
  modifiers: Array<Named & { price: number }>; note: string; status: ItemStatus; stationId: string; guestName: string;
}
export interface PaymentView {
  id: string; amount: number; method: PaymentMethod; kind: 'PAYMENT' | 'REFUND'; createdAt: string; reason: string | null;
}
export interface OrderEventView { from: OrderStatus | null; to: OrderStatus; actorName: string; reason: string | null; at: string }
export interface OrderView {
  id: string; number: number; type: OrderType; source: OrderSource; status: OrderStatus;
  tableId: string | null; tableLabel: string | null; sessionId: string | null; sessionVerified: boolean;
  customerName: string | null; customerPhone: string | null; address: string | null;
  zone: (Named & { id: string }) | null; note: string;
  subtotal: number; discount: number; discountReason: string | null; service: number; vat: number; deliveryFee: number;
  total: number; paid: number; items: OrderItemView[]; payments: PaymentView[]; events: OrderEventView[];
  driverId: string | null; driverName: string | null; rejectReason: string | null; cancelReason: string | null;
  createdAt: string; acceptedAt: string | null; readyAt: string | null; rated: boolean;
}

export interface Me {
  id: string; name: string; email: string; roleKey: string; roleNameAr: string; roleNameEn: string;
  permissions: Permission[]; stationId: string | null; restaurant: RestaurantPublic; lateAfterMin: number;
}
export interface LoginResult { token: string; me: Me }

export interface TableJoin {
  token: string; guestId: string; guestName: string; sessionId: string; tableLabel: string; restaurant: RestaurantPublic;
}
export interface SessionView {
  id: string; status: 'OPEN' | 'CLOSED'; tableLabel: string; orders: OrderView[];
  total: number; paid: number; remaining: number; openCalls: CallType[];
}
export interface PlacedOrder { order: OrderView; token: string }

export interface FloorTable {
  id: string; label: string; seats: number; area: string; waiterId: string | null; waiterName: string | null; active: boolean;
  qrToken?: string;
  session: null | {
    id: string; openedAt: string; verified: boolean; total: number; paid: number;
    orders: Array<{ id: string; number: number; status: OrderStatus }>; billRequested: boolean; guests: number;
  };
}
export interface CallView { id: string; type: CallType; tableLabel: string; tableId: string; createdAt: string; waiterId: string | null }

export interface NotificationView {
  id: string; kind: NotificationKind; params: NotificationParams; createdAt: string; read: boolean;
}

export interface ShiftView {
  id: string; userName: string; openedAt: string; closedAt: string | null; openingCash: number;
  countedCash: number | null; expectedCash: number; difference: number | null;
  totals: Record<PaymentMethod, number>; refunds: number;
}
export interface DriverSummary { driverId: string; name: string; openOrders: number; unsettled: number; unsettledCount: number }

export interface StaffUser {
  id: string; name: string; email: string; phone: string; roleId: string; roleKey: string; stationId: string | null; active: boolean;
}
export interface RoleView { id: string; key: string; nameAr: string; nameEn: string; permissions: Permission[] }
export interface IngredientView { id: string; name: string; unit: Unit; stockQty: number; lowAt: number; unitCost: number }
export interface RecipeLine { ingredientId: string; qty: number }
export interface CouponView extends Named {
  id: string; code: string; type: 'PERCENT' | 'FIXED'; value: number; minSubtotal: number; maxUses: number | null;
  usedCount: number; autoApply: boolean; active: boolean; endsAt: string | null;
}
export interface Settings extends Named {
  phone: string; serviceBps: number; vatBps: number; lateAfterMin: number; autoAcceptVerified: boolean; cancelAlertCount: number; slug: string;
}
export interface AuditEntry { id: string; userName: string; action: string; entity: string; entityId: string; data: Record<string, unknown>; at: string }

export interface Report {
  from: string; to: string;
  sales: number; collected: number; refunds: number; discounts: number; ordersCount: number; averageTicket: number;
  cancelledCount: number; cancelledValue: number; rejectedCount: number;
  ingredientCost: number; wasteCost: number; shiftDifference: number;
  avgPrepMinutes: number | null; avgRating: number | null; ratingsCount: number;
  byDay: Array<{ date: string; sales: number; orders: number }>;
  byType: Array<{ type: OrderType; sales: number; orders: number }>;
  byMethod: Array<{ method: PaymentMethod; amount: number }>;
  byHour: Array<{ hour: number; orders: number }>;
  topItems: Array<Named & { qty: number; sales: number }>;
}

export interface AssistantReply {
  picks: Array<{ itemId: string; qty: number; modifierIds: string[] }>;
  total: number; message: Record<'ar' | 'en', string>; askWaiter: boolean; source: 'rules' | 'model';
}
