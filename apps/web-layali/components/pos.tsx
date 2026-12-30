'use client';
import { useState } from 'react';
import { needsChoice, toast, useAction, useLang, useLocalCart, useStaff, useStaffMenu, useStaffZones, type useOutbox } from '@tabliya/api-client';
import { uid, type FloorTable, type MenuItem, type OrderType } from '@tabliya/contracts';
import { DishPage, LocalLines } from './menu';
import { Failed, Loading, Panel, Shot } from './ui';

/** Manual order entry for the till and the waiter's phone: a wall of small photos. */
export function Pos({ open, onClose, outbox, tables, tableId: fixedTable }: {
  open: boolean; onClose: () => void; outbox: ReturnType<typeof useOutbox>; tables: FloorTable[]; tableId?: string;
}) {
  const { t, name, money } = useLang();
  const { me } = useStaff();
  const menu = useStaffMenu();
  const zones = useStaffZones();
  const cart = useLocalCart(`pos:${me?.id}`, menu.data);
  const action = useAction();
  const [cat, setCat] = useState('');
  const [item, setItem] = useState<MenuItem | null>(null);
  const [type, setType] = useState<OrderType>('DINE_IN');
  const [tableId, setTableId] = useState('');
  const [customer, setCustomer] = useState({ name: '', phone: '', address: '' });
  const [zoneId, setZoneId] = useState('');
  const table = fixedTable ?? tableId;
  const kind = fixedTable ? 'DINE_IN' : type;
  const ready = cart.count > 0 && (kind === 'DINE_IN' ? !!table : kind === 'DELIVERY' ? !!(zoneId && customer.name && customer.phone && customer.address) : true);
  const items = menu.data?.items.filter((i) => i.active && (!cat || i.categoryId === cat)) ?? [];

  async function send() {
    const label = `${kind === 'DINE_IN' ? `${t('table')} ${tables.find((x) => x.id === table)?.label}` : t(kind === 'DELIVERY' ? 'delivery' : 'takeaway')} · ${money(cart.subtotal)}`;
    const res = await action.run(() => outbox.send({
      idempotencyKey: uid(), type: kind, lines: cart.payload(), tableId: kind === 'DINE_IN' ? table : undefined,
      zoneId: kind === 'DELIVERY' ? zoneId : undefined, customer: kind !== 'DINE_IN' && customer.phone && customer.name ? customer : undefined,
    }, label));
    if (!res) return;
    toast(res.queued ? t('queuedOffline') : t('saved'), res.queued ? 'alert' : 'success');
    cart.clear();
    onClose();
  }

  return (
    <>
      <Panel open={open} onClose={onClose} title={t('manualOrder')} wide
        footer={<button className="cta grow" data-testid="pos-send" disabled={!ready || action.busy} onClick={send}>{t('sendOrder')} · {money(cart.subtotal)}</button>}>
        {menu.error && !menu.data ? <Failed error={menu.error} retry={menu.reload} /> : !menu.data ? <Loading /> : (
          <>
            {!fixedTable && (
              <div className="duo">
                {(['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const).map((k) => (
                  <button key={k} className="seg" aria-pressed={type === k} onClick={() => setType(k)}>{t(k === 'DINE_IN' ? 'dineIn' : k === 'DELIVERY' ? 'delivery' : 'takeaway')}</button>
                ))}
              </div>
            )}
            {!fixedTable && type === 'DINE_IN' && (
              <select aria-label={t('table')} data-testid="pos-table" value={tableId} onChange={(e) => setTableId(e.target.value)}>
                <option value="">{t('table')}</option>
                {tables.map((x) => <option key={x.id} value={x.id}>{t('table')} {x.label}</option>)}
              </select>
            )}
            {kind !== 'DINE_IN' && (
              <div className="duo">
                <input aria-label={t('name')} placeholder={t('name')} value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
                <input aria-label={t('phone')} placeholder={t('phone')} inputMode="tel" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
              </div>
            )}
            {kind === 'DELIVERY' && (
              <>
                <select aria-label={t('zone')} value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
                  <option value="">{t('chooseZone')}</option>
                  {zones.data?.map((z) => <option key={z.id} value={z.id}>{name(z)} · {money(z.fee)}</option>)}
                </select>
                <input aria-label={t('address')} placeholder={t('address')} value={customer.address} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} />
              </>
            )}
            <div className="strip">
              <button className="seg" aria-pressed={!cat} onClick={() => setCat('')}>{t('menu')}</button>
              {menu.data.categories.map((c) => <button key={c.id} className="seg" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{name(c)}</button>)}
            </div>
            <div className="wall">
              {items.map((i) => (
                <button key={i.id} disabled={!i.available} data-testid={`pos-item-${i.nameEn}`}
                  onClick={() => (needsChoice(i) ? setItem(i) : cart.add({ itemId: i.id, qty: 1, modifierIds: [] }))}>
                  <Shot id={i.imageId} alt="" /><span>{name(i)}</span><small>{money(i.price)}</small>
                </button>
              ))}
            </div>
            <LocalLines cart={cart} />
          </>
        )}
      </Panel>
      <DishPage item={item} onClose={() => setItem(null)} onAdd={(line) => { cart.add(line); setItem(null); }} />
    </>
  );
}

export function Outbox({ outbox }: { outbox: ReturnType<typeof useOutbox> }) {
  const { t } = useLang();
  if (!outbox.queue.length) return null;
  return (
    <section className="slab" data-testid="outbox">
      <h3>{t('pendingSync')} ({outbox.queue.length})</h3>
      <ul>
        {outbox.queue.map((q) => (
          <li key={q.body.idempotencyKey} className="entry">
            <span className="grow">{q.label}{q.error && <span className="pill red">{q.error}</span>}</span>
            <button className="ghost danger" onClick={() => outbox.drop(q.body.idempotencyKey)}>{t('drop')}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
