'use client';
import { useState } from 'react';
import { motion } from 'motion/react';
import { trackSteps, useLang } from '@tabliya/api-client';
import type { OrderView } from '@tabliya/contracts';

/** A ring that fills as the order moves along. */
export function Track({ order }: { order: OrderView }) {
  const { t } = useLang();
  const s = trackSteps(order);
  if (s.stopped) return <p className="notice">{t(`st_${order.status}`)}: {order.rejectReason ?? order.cancelReason}</p>;
  const part = Math.max(0.04, s.index / Math.max(1, s.steps.length - 1));
  return (
    <div className="ring" data-testid="order-status" data-status={order.status}>
      <div className="ring-art">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" className="ring-back" />
          <motion.circle cx="60" cy="60" r="52" className="ring-fill" initial={false} animate={{ pathLength: part }} transition={{ duration: 0.3 }} />
        </svg>
        <strong>{t(`st_${order.status}`)}</strong>
      </div>
      <ol>{s.steps.map((step, i) => <li key={step} className={i <= s.index ? 'on' : ''} aria-current={i === s.index ? 'step' : undefined}>{t(`st_${step}`)}</li>)}</ol>
    </div>
  );
}

export function OrderLines({ order }: { order: OrderView }) {
  const { name, money } = useLang();
  return (
    <ul>
      {order.items.map((i) => (
        <li key={i.id} className="entry">
          <span className="qty">{i.qty}×</span>
          <span className="grow">{name(i)}<small>{[...i.modifiers.map(name), i.note, i.guestName].filter(Boolean).join(' · ')}</small></span>
          <span className="money">{money(i.lineTotal)}</span>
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
    <dl className="sums">
      {rows.map(([label, v]) => <div key={label}><dt>{label}</dt><dd>{money(v)}</dd></div>)}
      <div className="grand"><dt>{t('total')}</dt><dd data-testid="bill-total">{money(bill.total)}</dd></div>
      {!!bill.paid && <div><dt>{t('paid')}</dt><dd>{money(bill.paid)}</dd></div>}
    </dl>
  );
}

export function RatingForm({ onSend, done }: { onSend: (stars: number, comment: string) => Promise<unknown>; done: boolean }) {
  const { t } = useLang();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  if (done || sent) return <p className="notice">{t('thanks')}</p>;
  return (
    <div className="stack">
      <h3>{t('rate')}</h3>
      <div className="stars">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} className={n <= stars ? 'on' : ''} onClick={() => setStars(n)} aria-label={`${n}`} aria-pressed={n === stars}>★</button>)}
      </div>
      <label className="input">{t('comment')}<textarea value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)} /></label>
      <button className="cta" disabled={!stars} onClick={async () => { await onSend(stars, comment); setSent(true); }}>{t('sendRating')}</button>
    </div>
  );
}
