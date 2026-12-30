'use client';
import { useState } from 'react';
import { motion } from 'motion/react';
import {
  elapsed, orderActions, useAction, useCashier, useFloor, useLang, useNow, useOutbox, usePwa, useStaff, type OrderAction,
} from '@tabliya/api-client';
import { PAYMENT_METHODS, parsePounds, splitEvenly, uid, type OrderView, type PaymentMethod } from '@tabliya/contracts';
import { BillRows, OrderLines } from '@/components/order';
import { Outbox, Pos } from '@/components/pos';
import { StaffScreen } from '@/components/staff';
import { Empty, Failed, Loading, Panel, Stepper } from '@/components/ui';

export default function CashierPage() {
  return <StaffScreen permission="payments.take" screen="cashier" path="/cashier"><Cashier /></StaffScreen>;
}

type Dialog = { id: OrderAction['id']; order: OrderView } | null;
const LANES = [['incoming', 'incoming'], ['ready', 'readyOut'], ['toPay', 'toCollect'], ['kitchen', 'inKitchen']] as const;

/** Orders flow in horizontal lanes: what needs a hand is at the top. */
function Cashier() {
  usePwa();
  const c = useCashier();
  const { token, me, can, api } = useStaff();
  const { t, money } = useLang();
  const floor = useFloor();
  const outbox = useOutbox(token, me!.id);
  const action = useAction();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pos, setPos] = useState(false);
  const [panel, setPanel] = useState<'shift' | 'drivers' | null>(null);
  const shift = c.shift.data?.shift;

  const open = (order: OrderView, id: OrderAction['id']) => {
    if (id === 'accept' || id === 'serve' || id === 'out' || id === 'delivered') {
      void action.run(async () => { await api(`/orders/${order.id}/${id}`, {}); await c.orders.reload(); });
    } else setDialog({ id, order });
  };

  return (
    <main className="pad stack">
      <div className="toolbar">
        <button className="cta" data-testid="manual-order" onClick={() => setPos(true)}>+ {t('manualOrder')}</button>
        <button className="ghost" data-testid="shift-button" onClick={() => setPanel('shift')}>{shift ? `${t('shift')} · ${money(shift.expectedCash)}` : t('openShift')}</button>
        {can('delivery.manage') && <button className="ghost" onClick={() => setPanel('drivers')}>{t('drivers')}</button>}
      </div>
      <Outbox outbox={outbox} />
      {c.orders.error && !c.orders.data ? <Failed error={c.orders.error} retry={c.orders.reload} /> : !c.orders.data ? <Loading /> : (
        LANES.map(([key, label]) => (
          <section key={key} className={`lane lane-${key}`}>
            <h2>{t(label)}<span className="tally">{c[key].length}</span></h2>
            {!c[key].length ? <p className="soft">{key === 'incoming' ? t('noIncoming') : '—'}</p> : (
              <div className="lane-track">
                {c[key].map((o) => <Ticket key={o.id} order={o} busy={action.busy} onAction={(id) => open(o, id)} />)}
              </div>
            )}
          </section>
        ))
      )}
      <Pos open={pos} onClose={() => setPos(false)} outbox={outbox} tables={floor.tables.data ?? []} />
      <OrderDialog dialog={dialog} onClose={() => setDialog(null)} cashier={c} />
      <ShiftPanel open={panel === 'shift'} onClose={() => setPanel(null)} cashier={c} />
      <Panel open={panel === 'drivers'} onClose={() => setPanel(null)} title={t('drivers')}>
        {!c.drivers.data ? <Loading /> : !c.drivers.data.length ? <Empty /> : c.drivers.data.map((d) => (
          <div key={d.driverId} className="slab">
            <h3>{d.name}</h3>
            <p className="soft">{t('openOrders')}: {d.openOrders} · {t('unsettled')}: {money(d.unsettled)}</p>
            <button className="cta" disabled={!d.unsettledCount || action.busy} onClick={() => void action.run(async () => { await api('/delivery/settle', { driverId: d.driverId }); await c.drivers.reload(); }, t('saved'))}>{t('settle')}</button>
          </div>
        ))}
      </Panel>
    </main>
  );
}

function Ticket({ order, onAction, busy }: { order: OrderView; onAction: (id: OrderAction['id']) => void; busy: boolean }) {
  const { can } = useStaff();
  const { t, name, money } = useLang();
  const now = useNow(10_000);
  const where = order.tableLabel ? `${t('table')} ${order.tableLabel}` : order.type === 'DELIVERY' ? `${t('delivery')} · ${order.zone ? name(order.zone) : ''}` : t('takeaway');
  return (
    <motion.article layout initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22 }}
      className={`check st-${order.status}`} data-testid="order-card" data-number={order.number} data-status={order.status}>
      <header><strong>#{order.number}</strong><span>{elapsed(order.createdAt, now).minutes}′</span></header>
      <h3>{where}</h3>
      <p className="pill">{t(`st_${order.status}`)}</p>
      {order.status === 'PENDING' && !order.sessionVerified && <p className="pill red">{t('unverified')}</p>}
      {order.customerName && <p className="soft">{order.customerName} · <span dir="ltr">{order.customerPhone}</span>{order.address && ` · ${order.address}`}</p>}
      <ul>{order.items.map((i) => <li key={i.id}><b>{i.qty}×</b> {name(i)}{(i.modifiers.length > 0 || i.note) && <small>{[...i.modifiers.map(name), i.note].filter(Boolean).join('، ')}</small>}</li>)}</ul>
      {order.note && <p className="notice">{order.note}</p>}
      {order.driverName && <p className="soft">{t('driver')}: {order.driverName}</p>}
      <p className="line-row between"><span className="money big">{money(order.total)}</span>{order.paid > 0 && <span className="pill green">{t('paid')} {money(order.paid)}</span>}</p>
      <footer>
        {orderActions(order, can).map((a) => (
          <button key={a.id} className={a.tone === 'primary' ? 'cta' : a.tone === 'danger' ? 'ghost danger' : 'ghost'} disabled={busy} data-testid={a.id} onClick={() => onAction(a.id)}>{t(a.label)}</button>
        ))}
      </footer>
    </motion.article>
  );
}

function OrderDialog({ dialog, onClose, cashier }: { dialog: Dialog; onClose: () => void; cashier: ReturnType<typeof useCashier> }) {
  const { api } = useStaff();
  const { t, money, name } = useLang();
  const action = useAction();
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [kind, setKind] = useState<'PERCENT' | 'FIXED'>('PERCENT');
  const [parts, setParts] = useState(1);
  const [key, setKey] = useState('');
  const [seen, setSeen] = useState('');

  const current = dialog ? `${dialog.id}:${dialog.order.id}` : '';
  if (current !== seen) {
    setSeen(current);
    setText('');
    setParts(1);
    setKey(uid());
    setAmount(dialog ? String((dialog.id === 'refund' ? dialog.order.paid : dialog.id === 'pay' ? dialog.order.total - dialog.order.paid : 0) / 100) : '');
  }
  const order = dialog && (cashier.orders.data?.find((o) => o.id === dialog.order.id) ?? dialog.order);
  const submit = (path: string, body: unknown) => action.run(async () => {
    await api(`/orders/${order!.id}/${path}`, body);
    await Promise.all([cashier.orders.reload(), cashier.shift.reload()]);
    onClose();
  }, t('saved'));
  const value = parsePounds(amount);
  const titles = { reject: t('reject'), cancel: t('cancelOrder'), pay: t('pay'), refund: t('refund'), discount: t('discount'), assign: t('assignDriver'), print: t('print') } as const;

  let body = null;
  let footer = null;
  if (dialog && order) {
    if (dialog.id === 'reject' || dialog.id === 'cancel') {
      body = <label className="input">{t('reason')}<textarea data-testid="reason" value={text} onChange={(e) => setText(e.target.value)} /></label>;
      footer = <button className="cta grow" data-testid="confirm" disabled={!text.trim() || action.busy} onClick={() => void submit(dialog.id, { reason: text })}>{t('confirm')}</button>;
    } else if (dialog.id === 'pay' || dialog.id === 'refund') {
      body = (
        <>
          <BillRows bill={order} />
          <label className="input">{t('amount')}<input inputMode="decimal" dir="ltr" data-testid="amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          {dialog.id === 'pay' && (
            <div className="line-row between">
              <span>{t('splitBill')}</span>
              <Stepper value={parts} onChange={(n) => { const p = Math.min(20, Math.max(1, n)); setParts(p); setAmount(String(splitEvenly(order.total - order.paid, p)[0]! / 100)); }} />
            </div>
          )}
          <div className="duo" role="group" aria-label={t('method')}>
            {PAYMENT_METHODS.filter((m) => m !== 'ONLINE_DEMO').map((m) => <button key={m} className="seg" aria-pressed={method === m} onClick={() => setMethod(m)}>{t(`m_${m}`)}</button>)}
          </div>
          {dialog.id === 'refund' && <label className="input">{t('reason')}<input data-testid="reason" value={text} onChange={(e) => setText(e.target.value)} /></label>}
        </>
      );
      footer = (
        <button className="cta grow" data-testid="confirm" disabled={!value || action.busy || (dialog.id === 'refund' && !text.trim())}
          onClick={() => void submit(dialog.id === 'pay' ? 'payments' : 'refunds', dialog.id === 'pay' ? { amount: value, method, idempotencyKey: `${key}-${order.paid}` } : { amount: value, method, reason: text })}>
          {titles[dialog.id]} {value ? money(value) : ''}
        </button>
      );
    } else if (dialog.id === 'discount') {
      body = (
        <>
          <div className="duo">
            <button className="seg" aria-pressed={kind === 'PERCENT'} onClick={() => setKind('PERCENT')}>{t('percent')}</button>
            <button className="seg" aria-pressed={kind === 'FIXED'} onClick={() => setKind('FIXED')}>{t('fixed')}</button>
          </div>
          <label className="input">{t('value')}<input inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="input">{t('reason')}<input value={text} onChange={(e) => setText(e.target.value)} /></label>
        </>
      );
      footer = <button className="cta grow" disabled={value === null || !text.trim() || action.busy} onClick={() => void submit('discount', { type: kind, value, reason: text })}>{t('confirm')}</button>;
    } else if (dialog.id === 'assign') {
      body = cashier.drivers.data?.map((d) => (
        <button key={d.driverId} className="option" data-testid="driver-choice" aria-pressed={order.driverId === d.driverId} onClick={() => void submit('assign', { driverId: d.driverId })}>
          <span>{d.name}</span><small>{t('openOrders')}: {d.openOrders}</small>
        </button>
      )) ?? <Loading />;
    } else if (dialog.id === 'print') {
      body = <><OrderLines order={order} /><BillRows bill={order} /><Receipt order={order} title={name} /></>;
      footer = <button className="cta grow" onClick={() => {
        document.body.classList.add('print-receipt');
        window.addEventListener('afterprint', () => document.body.classList.remove('print-receipt'), { once: true });
        window.print();
      }}>{t('print')}</button>;
    }
  }
  return (
    <Panel open={!!dialog} onClose={onClose} title={order ? `${titles[dialog!.id as keyof typeof titles]} · #${order.number}` : ''} footer={footer}>{body}</Panel>
  );
}

function Receipt({ order, title }: { order: OrderView; title: (o: { nameAr: string; nameEn: string }) => string }) {
  const { me } = useStaff();
  const { t, date, time, money } = useLang();
  return (
    <div className="receipt">
      <h3>{title(me!.restaurant)}</h3>
      <p>{me!.restaurant.phone}<br />{t('orderNo', { n: order.number })} · {date(order.createdAt)} {time(order.createdAt)}<br />{order.tableLabel ? `${t('table')} ${order.tableLabel}` : order.customerName}</p>
      <hr />
      {order.items.map((i) => <div key={i.id} className="receipt-row"><span>{i.qty}× {title(i)}</span><span>{money(i.lineTotal)}</span></div>)}
      <hr />
      <BillRows bill={order} />
      <p>{t('thanks')}</p>
    </div>
  );
}

function ShiftPanel({ open, onClose, cashier }: { open: boolean; onClose: () => void; cashier: ReturnType<typeof useCashier> }) {
  const { api } = useStaff();
  const { t, money, time } = useLang();
  const action = useAction();
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<number | null>(null);
  const shift = cashier.shift.data?.shift;
  const value = parsePounds(amount);
  const run = (fn: () => Promise<unknown>) => action.run(async () => { await fn(); setAmount(''); await cashier.shift.reload(); }, t('saved'));
  return (
    <Panel open={open} onClose={() => { setResult(null); onClose(); }} title={t('shift')}>
      {!cashier.shift.data ? <Loading /> : (
        <>
          {result !== null && <p className="notice">{t('difference')}: <b>{money(result)}</b></p>}
          {shift ? (
            <>
              <p className="soft">{shift.userName} · {time(shift.openedAt)}</p>
              <dl className="sums">
                <div><dt>{t('openingCash')}</dt><dd>{money(shift.openingCash)}</dd></div>
                {(['CASH', 'CARD', 'WALLET'] as const).map((m) => <div key={m}><dt>{t(`m_${m}`)}</dt><dd>{money(shift.totals[m])}</dd></div>)}
                <div className="grand"><dt>{t('expectedCash')}</dt><dd>{money(shift.expectedCash)}</dd></div>
              </dl>
              <label className="input">{t('countedCash')}<input inputMode="decimal" data-testid="counted-cash" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <button className="cta" disabled={value === null || action.busy} onClick={() => void run(async () => {
                const closed = await api<{ difference: number }>('/shifts/close', { countedCash: value });
                setResult(closed.difference);
              })}>{t('closeShift')}</button>
            </>
          ) : (
            <>
              <p className="soft">{t('noShift')}</p>
              <label className="input">{t('openingCash')}<input inputMode="decimal" data-testid="opening-cash" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <button className="cta" data-testid="open-shift" disabled={value === null || action.busy} onClick={() => void run(async () => { await api('/shifts/open', { openingCash: value }); setResult(null); })}>{t('openShift')}</button>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
