import type { OrderView, Permission } from '@tabliya/contracts';
import type { Key } from './dict';

export interface OrderAction {
  id: 'accept' | 'reject' | 'serve' | 'pay' | 'discount' | 'refund' | 'cancel' | 'assign' | 'out' | 'delivered' | 'print';
  label: Key; tone: 'primary' | 'danger' | 'plain';
}

/** Which buttons an order gets for this staff member. The server checks all of it again. */
export function orderActions(o: OrderView, can: (p: Permission) => boolean): OrderAction[] {
  const out: OrderAction[] = [];
  const add = (id: OrderAction['id'], label: Key, tone: OrderAction['tone'] = 'plain') => out.push({ id, label, tone });
  const closed = o.status === 'PAID' || o.status === 'REJECTED' || o.status === 'CANCELLED';
  const due = o.total - o.paid;
  if (o.status === 'PENDING' && can('orders.accept')) { add('accept', 'accept', 'primary'); add('reject', 'reject', 'danger'); }
  if (o.status === 'READY' && o.type !== 'DELIVERY' && (can('floor.use') || can('payments.take'))) add('serve', o.type === 'TAKEAWAY' ? 'handOver' : 'markServed', 'primary');
  if (o.type === 'DELIVERY' && ['ACCEPTED', 'PREPARING', 'READY'].includes(o.status) && can('delivery.manage')) add('assign', 'assignDriver');
  if (o.type === 'DELIVERY' && o.status === 'READY' && can('delivery.manage') && o.driverId) add('out', 'markOut', 'primary');
  if (o.status === 'OUT_FOR_DELIVERY' && can('delivery.manage')) add('delivered', 'markDelivered', 'primary');
  if (!closed && o.status !== 'PENDING' && due > 0 && can('payments.take')) add('pay', 'pay', o.status === 'SERVED' || o.status === 'DELIVERED' ? 'primary' : 'plain');
  if (!closed && o.status !== 'PENDING' && can('discounts.apply')) add('discount', 'discount');
  if (o.paid > 0 && can('refunds.apply')) add('refund', 'refund', 'danger');
  if (!closed && o.status !== 'PENDING' && o.status !== 'SERVED' && o.status !== 'DELIVERED' && o.paid === 0 && can('orders.cancel')) add('cancel', 'cancelOrder', 'danger');
  add('print', 'print');
  return out;
}
