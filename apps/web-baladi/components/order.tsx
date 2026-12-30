'use client';
import { useState } from 'react';
import { trackSteps, useLang } from '@tabliya/api-client';
import type { OrderView } from '@tabliya/contracts';

export function Track({ order }: { order: OrderView }) {
  const { t } = useLang();
  const s = trackSteps(order);
  if (s.stopped) return <p className="hint">{t(`st_${order.status}`)}: {order.rejectReason ?? order.cancelReason}</p>;
  return (
    <ol className="steps" data-testid="order-status" data-status={order.status}>
      {s.steps.map((step, i) => <li key={step} className={i < s.index ? 'done' : i === s.index ? 'now' : ''} aria-current={i === s.index ? 'step' : undefined}>{t(`st_${step}`)}</li>)}
    </ol>
  );
}

export function OrderLines({ order }: { order: OrderView }) {
  const { name, money } = useLang();
  return (
    <ul>
      {order.items.map((i) => (
        <li key={i.id} className="line">
          <b>×{i.qty}</b>
          <span className="grow">{name(i)}<span className="muted" style={{ display: 'block' }}>{[...i.modifiers.map(name), i.note, i.guestName].filter(Boolean).join(' · ')}</span></span>
          <span className="price">{money(i.lineTotal)}</span>
        </li>
      ))}
    </ul>
  );
}

export function BillRows({ bill }: { bill: { subtotal: number; discount?: number; service: number; vat: number; deliveryFee?: number; total: number; paid?: number } }) {
  const { t, money } = useLang();
  const rows: Array<[string, number]> = [[t('subtotal'), bill.subtotal]];
  if (bill.discount) rows.push([t('discount'), -bill.discount]);
  if (bill.service) rows.push([t('service'), bill.service]);
  if (bill.vat) rows.push([t('vat'), bill.vat]);
  if (bill.deliveryFee) rows.push([t('deliveryFee'), bill.deliveryFee]);
  return (
    <div className="bill">
      {rows.map(([label, v]) => <div key={label}><span>{label}</span><span>{money(v)}</span></div>)}
      <div className="total"><span>{t('total')}</span><span data-testid="bill-total">{money(bill.total)}</span></div>
      {!!bill.paid && <div><span>{t('paid')}</span><span>{money(bill.paid)}</span></div>}
    </div>
  );
}

export function RatingForm({ onSend, done }: { onSend: (stars: number, comment: string) => Promise<unknown>; done: boolean }) {
  const { t } = useLang();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  if (done || sent) return <p className="hint">{t('thanks')} 🌟</p>;
  return (
    <div className="stack">
      <h3>{t('rate')}</h3>
      <div className="stars">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} className={n <= stars ? 'on' : ''} onClick={() => setStars(n)} aria-label={`${n}`} aria-pressed={n === stars}>★</button>)}
      </div>
      <label className="field">{t('comment')}<textarea value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)} /></label>
      <button className="btn solid" disabled={!stars} onClick={async () => { await onSend(stars, comment); setSent(true); }}>{t('sendRating')}</button>
    </div>
  );
}
