'use client';
import { useState } from 'react';
import { motion } from 'motion/react';
import { trackSteps, useLang } from '@tabliya/api-client';
import type { OrderView } from '@tabliya/contracts';

/** Big blocks that light up one after another. */
export function Track({ order }: { order: OrderView }) {
  const { t } = useLang();
  const s = trackSteps(order);
  if (s.stopped) return <p className="flag red">{t(`st_${order.status}`)}: {order.rejectReason ?? order.cancelReason}</p>;
  return (
    <div className="blocks" data-testid="order-status" data-status={order.status}>
      <strong>{t(`st_${order.status}`)}</strong>
      <ol>
        {s.steps.map((step, i) => (
          <li key={step} className={i <= s.index ? 'on' : ''} aria-current={i === s.index ? 'step' : undefined}>
            <motion.i initial={false} animate={{ scaleY: i === s.index ? [1, 1.5, 1] : 1 }} transition={{ duration: 0.3 }} />
            <span>{t(`st_${step}`)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function OrderLines({ order }: { order: OrderView }) {
  const { name, money } = useLang();
  return (
    <ul>
      {order.items.map((i) => (
        <li key={i.id} className="row-line">
          <span className="count">{i.qty}</span>
          <span className="grow"><b>{name(i)}</b><small>{[...i.modifiers.map(name), i.note, i.guestName].filter(Boolean).join(' · ')}</small></span>
          <em>{money(i.lineTotal)}</em>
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
    <table className="slip-table">
      <tbody>
        {rows.map(([label, v]) => <tr key={label}><th>{label}</th><td>{money(v)}</td></tr>)}
        <tr className="total"><th>{t('total')}</th><td data-testid="bill-total">{money(bill.total)}</td></tr>
        {!!bill.paid && <tr><th>{t('paid')}</th><td>{money(bill.paid)}</td></tr>}
      </tbody>
    </table>
  );
}

export function RatingForm({ onSend, done }: { onSend: (stars: number, comment: string) => Promise<unknown>; done: boolean }) {
  const { t } = useLang();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  if (done || sent) return <p className="flag">{t('thanks')}</p>;
  return (
    <div className="stack">
      <h3>{t('rate')}</h3>
      <div className="stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} className={n <= stars ? 'on' : ''} onClick={() => setStars(n)} aria-label={`${n}`} aria-pressed={n === stars}>★</button>)}</div>
      <label className="box">{t('comment')}<textarea value={comment} maxLength={300} onChange={(e) => setComment(e.target.value)} /></label>
      <button className="key red" disabled={!stars} onClick={async () => { await onSend(stars, comment); setSent(true); }}>{t('sendRating')}</button>
    </div>
  );
}
