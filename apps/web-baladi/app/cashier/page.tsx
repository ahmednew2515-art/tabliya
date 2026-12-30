'use client';
import { useState } from 'react';
import { motion } from 'motion/react';
import {
  orderActions, useAction, useCashier, useLang, useNow, elapsed, useOutbox, usePwa, useStaff, useFloor, type OrderAction,
} from '@tabliya/api-client';
import { PAYMENT_METHODS, parsePounds, splitEvenly, uid, type OrderView, type PaymentMethod } from '@tabliya/contracts';
import { Outbox, Pos } from '@/components/pos';
import { BillRows, OrderLines } from '@/components/order';
import { Empty, Failed, Loading, Sheet, Stepper } from '@/components/ui';
import { StaffScreen } from '@/components/staff';

export default function CashierPage() {
  return <StaffScreen permission="payments.take" screen="cashier" path="/cashier"><Cashier /></StaffScreen>;
}

type Dialog = { id: OrderAction['id']; order: OrderView } | null;
const COLS = [['incoming', 'incoming'], ['kitchen', 'inKitchen'], ['ready', 'readyOut'], ['toPay', 'toCollect']] as const;

function Cashier() {
  usePwa();
  const c = useCashier();
  const { token, me, can } = useStaff();
  const { t, money } = useLang();
  const floor = useFloor();
  const outbox = useOutbox(token, me!.id);
  const action = useAction();
  const [tab, setTab] = useState<(typeof COLS)[number][0]>('incoming');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pos, setPos] = useState(false);
  const [panel, setPanel] = useState<'shift' | 'drivers' | null>(null);
  const api = useStaff().api;

  const open = (order: OrderView, id: OrderAction['id']) => {
    if (id === 'accept' || id === 'serve' || id === 'out' || id === 'delivered') {
      void action.run(async () => { await api(`/orders/${order.id}/${id}`, {}); await c.orders.reload(); });
    } else setDialog({ id, order });
  };
  const shift = c.shift.data?.shift;

  return (
    <main className="page wide stack">
      <div className="row">
        <button className="btn primary" data-testid="manual-order" onClick={() => setPos(true)}>+ {t('manualOrder')}</button>
        <button className="btn" data-testid="shift-button" onClick={() => setPanel('shift')}>{shift ? `${t('shift')} · ${money(shift.expectedCash)}` : t('openShift')}</button>
        {can('delivery.manage') && <button className="btn" onClick={() => setPanel('drivers')}>{t('drivers')}</button>}
      </div>
      <Outbox outbox={outbox} />
      {c.orders.error && !c.orders.data ? <Failed error={c.orders.error} retry={c.orders.reload} /> : !c.orders.data ? <Loading /> : (
        <>
          <div className="scroller only-narrow" role="tablist">
            {COLS.map(([key, label]) => <button key={key} role="tab" className="chip" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>{t(label)} ({c[key].length})</button>)}
          </div>
          <div className="board" style={{ ['--cols' as string]: 4 }}>
            {COLS.map(([key, label]) => (
              <section key={key} className={tab === key ? 'active' : ''}>
                <h2>{t(label)} <span className="count">{c[key].length}</span></h2>
                {!c[key].length && <Empty text={key === 'incoming' ? t('noIncoming') : undefined} />}
                {c[key].map((o) => <OrderCard key={o.id} order={o} onAction={(id) => open(o, id)} busy={action.busy} />)}
              </section>
            ))}
          </div>
        </>
      )}
      <Pos open={pos} onClose={() => setPos(false)} outbox={outbox} tables={floor.tables.data ?? []} />
      <OrderDialog dialog={dialog} onClose={() => setDialog(null)} cashier={c} />
      <ShiftSheet open={panel === 'shift'} onClose={() => setPanel(null)} cashier={c} />
      <Sheet open={panel === 'drivers'} onClose={() => setPanel(null)} title={t('drivers')}>
        {!c.drivers.data ? <Loading /> : !c.drivers.data.length ? <Empty /> : c.drivers.data.map((d) => (
          <div key={d.driverId} className="card row between">
            <span className="grow"><b>{d.name}</b><span className="muted" style={{ display: 'block' }}>{t('openOrders')}: {d.openOrders} · {t('unsettled')}: {money(d.unsettled)}</span></span>
            <button className="btn solid" disabled={!d.unsettledCount || action.busy} onClick={() => void action.run(async () => { await api('/delivery/settle', { driverId: d.driverId }); await c.drivers.reload(); }, t('saved'))}>{t('settle')}</button>
          </div>
        ))}
      </Sheet>
    </main>
  );
}

function OrderCard({ order, onAction, busy }: { order: OrderView; onAction: (id: OrderAction['id']) => void; busy: boolean }) {
  const { can } = useStaff();
  const { t, name, money, time } = useLang();
  const now = useNow(10_000);
  const where = order.tableLabel ? `${t('table')} ${order.tableLabel}` : order.type === 'DELIVERY' ? `${t('delivery')} · ${order.zone ? name(order.zone) : ''}` : t('takeaway');
  return (
    <motion.article layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}
      className={`card ticket${order.status === 'PENDING' ? ' fresh' : ''}`} data-testid="order-card" data-number={order.number} data-status={order.status}>
      <header><span className="num">#{order.number}</span><span className="tag gold">{t(`st_${order.status}`)}</span></header>
      <p><b>{where}</b> <span className="muted">· {time(order.createdAt)} · {elapsed(order.createdAt, now).minutes}′</span></p>
      {order.status === 'PENDING' && !order.sessionVerified && <p className="tag red">{t('unverified')}</p>}
      {order.customerName && <p className="muted">{order.customerName} · <span dir="ltr">{order.customerPhone}</span>{order.address && ` · ${order.address}`}</p>}
      <ul>{order.items.map((i) => <li key={i.id}><b>×{i.qty}</b>{name(i)}{(i.modifiers.length > 0 || i.note) && <small>{[...i.modifiers.map(name), i.note].filter(Boolean).join('، ')}</small>}</li>)}</ul>
      {order.note && <p className="hint">{order.note}</p>}
      {order.driverName && <p className="muted">{t('driver')}: {order.driverName}</p>}
      <p className="row between"><span className="price">{money(order.total)}</span>{order.paid > 0 && <span className="tag green">{t('paid')} {money(order.paid)}</span>}</p>
      <div className="row">
        {orderActions(order, can).map((a) => (
          <button key={a.id} className={`btn ${a.tone === 'primary' ? 'primary' : a.tone === 'danger' ? 'danger' : ''}`} disabled={busy} data-testid={a.id} onClick={() => onAction(a.id)}>{t(a.label)}</button>
        ))}
      </div>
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
  const [seen, setSeen] = useState<string>('');

  const current = dialog ? `${dialog.id}:${dialog.order.id}:${dialog.order.paid}` : '';
  if (current !== seen) {
    setSeen(current);
    setText('');
    setParts(1);
    setKey(uid());
    setAmount(dialog ? String((dialog.id === 'refund' ? dialog.order.paid : dialog.id === 'pay' ? dialog.order.total - dialog.order.paid : 0) / 100) : '');
  }
  // The live copy, so a partial payment updates the dialog.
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
      body = <label className="field">{t('reason')}<textarea data-testid="reason" value={text} onChange={(e) => setText(e.target.value)} /></label>;
      footer = <button className="btn primary grow" data-testid="confirm" disabled={!text.trim() || action.busy} onClick={() => void submit(dialog.id, { reason: text })}>{t('confirm')}</button>;
    } else if (dialog.id === 'pay' || dialog.id === 'refund') {
      body = (
        <>
          <BillRows bill={order} />
          <label className="field">{t('amount')}<input inputMode="decimal" dir="ltr" data-testid="amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          {dialog.id === 'pay' && (
            <div className="row between">
              <span>{t('splitBill')}</span>
              <Stepper value={parts} onChange={(n) => { const p = Math.min(20, Math.max(1, n)); setParts(p); setAmount(String(splitEvenly(order.total - order.paid, p)[0]! / 100)); }} />
            </div>
          )}
          <div className="row" role="group" aria-label={t('method')}>
            {PAYMENT_METHODS.filter((m) => m !== 'ONLINE_DEMO').map((m) => <button key={m} className="chip grow" aria-pressed={method === m} onClick={() => setMethod(m)}>{t(`m_${m}`)}</button>)}
          </div>
          {dialog.id === 'refund' && <label className="field">{t('reason')}<input data-testid="reason" value={text} onChange={(e) => setText(e.target.value)} /></label>}
        </>
      );
      footer = (
        <button className="btn primary big grow" data-testid="confirm" disabled={!value || action.busy || (dialog.id === 'refund' && !text.trim())}
          onClick={() => void submit(dialog.id === 'pay' ? 'payments' : 'refunds', dialog.id === 'pay' ? { amount: value, method, idempotencyKey: `${key}-${order.paid}` } : { amount: value, method, reason: text })}>
          {titles[dialog.id]} {value ? money(value) : ''}
        </button>
      );
    } else if (dialog.id === 'discount') {
      body = (
        <>
          <div className="row">
            <button className="chip grow" aria-pressed={kind === 'PERCENT'} onClick={() => setKind('PERCENT')}>{t('percent')}</button>
            <button className="chip grow" aria-pressed={kind === 'FIXED'} onClick={() => setKind('FIXED')}>{t('fixed')}</button>
          </div>
          <label className="field">{t('value')}<input inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="field">{t('reason')}<input value={text} onChange={(e) => setText(e.target.value)} /></label>
        </>
      );
      // Percentages travel as basis points: 10% = 1000, the same ×100 as money.
      footer = <button className="btn primary grow" disabled={value === null || !text.trim() || action.busy} onClick={() => void submit('discount', { type: kind, value, reason: text })}>{t('confirm')}</button>;
    } else if (dialog.id === 'assign') {
      body = cashier.drivers.data?.map((d) => (
        <button key={d.driverId} className="choice" data-testid="driver-choice" aria-pressed={order.driverId === d.driverId} onClick={() => void submit('assign', { driverId: d.driverId })}>
          <span>{d.name}</span><span className="muted">{t('openOrders')}: {d.openOrders}</span>
        </button>
      )) ?? <Loading />;
    } else if (dialog.id === 'print') {
      body = <><OrderLines order={order} /><BillRows bill={order} /><Receipt order={order} title={name} /></>;
      footer = <button className="btn solid grow" onClick={() => {
        document.body.classList.add('print-receipt');
        window.addEventListener('afterprint', () => document.body.classList.remove('print-receipt'), { once: true });
        window.print();
      }}>{t('print')}</button>;
    }
  }
  return (
    <Sheet open={!!dialog} onClose={onClose} title={order ? `${titles[dialog!.id as keyof typeof titles]} · #${order.number}` : ''} footer={footer}>{body}</Sheet>
  );
}

function Receipt({ order, title }: { order: OrderView; title: (o: { nameAr: string; nameEn: string }) => string }) {
  const { me } = useStaff();
  const { t, date, time, money } = useLang();
  return (
    <div className="receipt">
      <h3>{title(me!.restaurant)}</h3>
      <p style={{ textAlign: 'center' }}>{me!.restaurant.phone}<br />{t('orderNo', { n: order.number })} · {date(order.createdAt)} {time(order.createdAt)}<br />{order.tableLabel ? `${t('table')} ${order.tableLabel}` : order.customerName}</p>
      <hr />
      {order.items.map((i) => <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{i.qty}× {title(i)}</span><span>{money(i.lineTotal)}</span></div>)}
      <hr />
      <BillRows bill={order} />
      <p style={{ textAlign: 'center' }}>{t('thanks')}</p>
    </div>
  );
}

function ShiftSheet({ open, onClose, cashier }: { open: boolean; onClose: () => void; cashier: ReturnType<typeof useCashier> }) {
  const { api } = useStaff();
  const { t, money, time } = useLang();
  const action = useAction();
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<number | null>(null);
  const shift = cashier.shift.data?.shift;
  const value = parsePounds(amount);
  const run = (fn: () => Promise<unknown>) => action.run(async () => { await fn(); setAmount(''); await cashier.shift.reload(); }, t('saved'));
  return (
    <Sheet open={open} onClose={() => { setResult(null); onClose(); }} title={t('shift')}>
      {!cashier.shift.data ? <Loading /> : (
        <>
          {result !== null && <p className="hint">{t('difference')}: <b>{money(result)}</b></p>}
          {shift ? (
            <div className="stack">
              <p className="muted">{shift.userName} · {time(shift.openedAt)}</p>
              <div className="bill">
                <div><span>{t('openingCash')}</span><span>{money(shift.openingCash)}</span></div>
                {(['CASH', 'CARD', 'WALLET'] as const).map((m) => <div key={m}><span>{t(`m_${m}`)}</span><span>{money(shift.totals[m])}</span></div>)}
                <div className="total"><span>{t('expectedCash')}</span><span>{money(shift.expectedCash)}</span></div>
              </div>
              <label className="field">{t('countedCash')}<input inputMode="decimal" data-testid="counted-cash" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <button className="btn primary" disabled={value === null || action.busy} onClick={() => void run(async () => {
                const closed = await api<{ difference: number }>('/shifts/close', { countedCash: value });
                setResult(closed.difference);
              })}>{t('closeShift')}</button>
            </div>
          ) : (
            <div className="stack">
              <p className="muted">{t('noShift')}</p>
              <label className="field">{t('openingCash')}<input inputMode="decimal" data-testid="opening-cash" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <button className="btn solid" data-testid="open-shift" disabled={value === null || action.busy} onClick={() => void run(async () => { await api('/shifts/open', { openingCash: value }); setResult(null); })}>{t('openShift')}</button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}
