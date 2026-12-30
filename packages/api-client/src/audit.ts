import type { AuditEntry, Lang } from '@tabliya/contracts';

const ACTIONS: Record<string, readonly [string, string]> = {
  'order.cancel': ['لغى طلب', 'Cancelled an order'],
  'order.reject': ['رفض طلب', 'Declined an order'],
  'order.discount': ['عمل خصم', 'Gave a discount'],
  'order.refund': ['عمل مرتجع', 'Refunded'],
  'shift.open': ['فتح وردية', 'Opened a shift'],
  'shift.close': ['قفل وردية', 'Closed a shift'],
  'delivery.settle': ['استلم فلوس المندوب', 'Collected driver cash'],
  'table.move': ['نقل ترابيزة', 'Moved a table'],
  'table.merge': ['دمج ترابيزتين', 'Merged tables'],
  'table.close': ['قفل ترابيزة', 'Closed a table'],
  'table.rotateQr': ['غيّر كود ترابيزة', 'Changed a table code'],
  'item.soldout': ['علّم صنف خلص', 'Marked sold out'],
  'item.back': ['رجّع صنف', 'Marked available'],
  'item.price': ['غيّر سعر', 'Changed a price'],
  'item.hide': ['شال صنف', 'Removed an item'],
  'user.create': ['ضاف موظف', 'Added staff'],
  'user.update': ['عدّل موظف', 'Edited staff'],
  'role.update': ['غيّر صلاحيات', 'Changed permissions'],
  'settings.update': ['غيّر الإعدادات', 'Changed settings'],
  'coupon.create': ['ضاف عرض', 'Added an offer'],
  'coupon.update': ['عدّل عرض', 'Edited an offer'],
  'coupon.delete': ['مسح عرض', 'Deleted an offer'],
  'stock.purchase': ['سجّل شراء', 'Recorded a purchase'],
  'stock.waste': ['سجّل هالك', 'Recorded waste'],
  'stock.adjust': ['سوّى المخزون', 'Adjusted stock'],
};

export const auditAction = (action: string, lang: Lang) => ACTIONS[action]?.[lang === 'ar' ? 0 : 1] ?? action;

/** The part of an audit entry a person cares about: the reason, or what was touched. */
export function auditDetail(e: AuditEntry, money: (n: number) => string): string {
  const d = e.data;
  return [
    typeof d.number === 'number' ? `#${d.number}` : null,
    d.name ?? d.label ?? d.to ?? d.code ?? null,
    typeof d.amount === 'number' ? money(d.amount) : typeof d.total === 'number' ? money(d.total) : null,
    d.reason ?? d.note ?? null,
  ].filter(Boolean).join(' · ');
}
