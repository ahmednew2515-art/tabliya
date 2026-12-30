import type { Lang } from './enums';
import { formatMoney } from './money';

export const NOTIFICATION_KINDS = [
  'order.new', 'order.newDelivery', 'order.accepted', 'order.rejected', 'order.cancelled', 'order.ready',
  'order.readyStaff', 'order.kitchen', 'order.out', 'order.assigned', 'order.late', 'call.waiter', 'call.bill',
  'item.soldout', 'item.back', 'stock.low', 'cancel.spike',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export type NotificationParams = Record<string, string | number>;

const money = (p: NotificationParams, l: Lang) => formatMoney(Number(p.total ?? 0), l);
const where = (p: NotificationParams, l: Lang) =>
  p.table ? (l === 'ar' ? `ترابيزة ${p.table}` : `table ${p.table}`)
    : p.type === 'DELIVERY' ? (l === 'ar' ? 'دليفري' : 'delivery') : (l === 'ar' ? 'تيك أواي' : 'takeaway');
const pick = (p: NotificationParams, l: Lang, key: string) => String(p[`${key}${l === 'ar' ? 'Ar' : 'En'}`] ?? '');

const TEXTS: Record<NotificationKind, Record<Lang, (p: NotificationParams) => string>> = {
  'order.new': {
    ar: (p) => `طلب جديد من ${where(p, 'ar')} · ${p.count} أصناف · ${money(p, 'ar')}`,
    en: (p) => `New order from ${where(p, 'en')} · ${p.count} items · ${money(p, 'en')}`,
  },
  'order.newDelivery': {
    ar: (p) => `دليفري جديد · ${pick(p, 'ar', 'zone')} · ${money(p, 'ar')}`,
    en: (p) => `New delivery · ${pick(p, 'en', 'zone')} · ${money(p, 'en')}`,
  },
  'order.accepted': { ar: () => 'طلبك بدأ يتحضّر', en: () => 'Your order is being prepared' },
  'order.rejected': { ar: (p) => `طلبك اترفض: ${p.reason}`, en: (p) => `Your order was declined: ${p.reason}` },
  'order.cancelled': { ar: (p) => `طلب ${p.number} اتلغى: ${p.reason}`, en: (p) => `Order ${p.number} cancelled: ${p.reason}` },
  'order.ready': { ar: () => 'طلبك جاهز', en: () => 'Your order is ready' },
  'order.readyStaff': {
    ar: (p) => `طلب ${where(p, 'ar')} جاهز (رقم ${p.number})`,
    en: (p) => `Order ${p.number} for ${where(p, 'en')} is ready`,
  },
  'order.kitchen': { ar: (p) => `طلب ${p.number} دخل المطبخ`, en: (p) => `Order ${p.number} sent to the kitchen` },
  'order.out': { ar: () => 'طلبك في الطريق', en: () => 'Your order is on the way' },
  'order.assigned': { ar: (p) => `طلب ${p.number} اتسند لك`, en: (p) => `Order ${p.number} was assigned to you` },
  'order.late': { ar: (p) => `طلب ${p.number} عدّى ${p.minutes} دقيقة`, en: (p) => `Order ${p.number} is over ${p.minutes} minutes` },
  'call.waiter': { ar: (p) => `ترابيزة ${p.table} بتنادي الويتر`, en: (p) => `Table ${p.table} is calling` },
  'call.bill': { ar: (p) => `ترابيزة ${p.table} عايزة الحساب`, en: (p) => `Table ${p.table} wants the bill` },
  'item.soldout': { ar: (p) => `خلص: ${pick(p, 'ar', 'item')}`, en: (p) => `Sold out: ${pick(p, 'en', 'item')}` },
  'item.back': { ar: (p) => `رجع متاح: ${pick(p, 'ar', 'item')}`, en: (p) => `Back on the menu: ${pick(p, 'en', 'item')}` },
  'stock.low': { ar: (p) => `المخزون قرّب يخلص: ${p.name}`, en: (p) => `Low stock: ${p.name}` },
  'cancel.spike': { ar: (p) => `الإلغاءات زادت النهارده: ${p.count}`, en: (p) => `Cancellations are up today: ${p.count}` },
};

export function notificationText(kind: NotificationKind, params: NotificationParams, lang: Lang): string {
  return TEXTS[kind][lang](params);
}
