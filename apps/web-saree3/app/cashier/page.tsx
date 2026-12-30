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
import { Empty, Failed, Loading, Modal, Stepper } from '@/components/ui';

export default function CashierPage() {
  return <StaffScreen permission="payments.take" screen="cashier" path="/cashier"><Cashier /></StaffScreen>;
}

type Dialog = { id: OrderAction['id']; order: OrderView } | null;
const FILTERS = [['incoming', 'incoming'], ['kitchen', 'inKitchen'], ['ready', 'readyOut'], ['toPay', 'toCollect']] as const;
type Filter = (typeof FILTERS)[number][0] | 'all';

/** One wall of orders with four giant counters that filter it. New orders always come first. */
function Cashier() {
  usePwa();
  const c = useCashier();
  const { token, me, can, api } = useStaff();
  const { t, money } = useLang();
  const floor = useFloor();
  const outbox = useOutbox(token, me!.id);
  const action = useAction();
  const [filter, setFilter] = useState<Filter>('all');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pos, setPos] = useState(false);
  const [panel, setPanel] = useState<'shift' | 'drivers' | null>(null);
  const shift = c.shift.data?.shift;
  const shown = filter === 'all' ? [...c.incoming, ...c.ready, ...c.toPay, ...c.kitchen] : c[filter];

  const open = (order: OrderView, id: OrderAction['id']) => {
    if (id === 'accept' || id === 'serve' || id === 'out' || id === 'delivered') {
      void action.run(async () => { await api(`/orders/${order.id}/${id}`, {}); await c.orders.reload(); });
    } else setDialog({ id, order });
  };

  return (
    <main className="page wide stack">
      <div className="wrap">
        <button className="key red big" data-testid="manual-order" onClick={() => setPos(true)}>+ {t('manualOrder')}</button>
        <button className="key yellow" data-testid="shift-button" onClick={() => setPanel('shift')}>{shift ? `${t('shift')} · ${money(shift.expectedCash)}` : t('openShift')}</button>
        {can('delivery.manage') && <button className="key" onClick={() => setPanel('drivers')}>{t('drivers')}</button>}
      </div>
      <Outbox outbox={outbox} />
      <div className="counters" role="group">
        {FILTERS.map(([key, label]) => (
          <button key={key} className={`counter-${key}`} aria-pressed={filter === key} onClick={() => setFilter((f) => (f === key ? 'all' : key))}>
            <strong>{c[key].length}</strong><span>{t(label)}</span>
          </button>
        ))}
      </div>
      {c.orders.error && !c.orders.data ? <Failed error={c.orders.error} retry={c.orders.reload} /> : !c.orders.data ? <Loading /> : !shown.length ? <Empty text={filter === 'incoming' ? t('noIncoming') : undefined} /> : (
        <div className="wall">
          {shown.map((o) => <Ticket key={o.id} order={o} busy={action.busy} onAction={(id) => open(o, id)} />)}
        </div>
      )}
      <Pos open={pos} onClose={() => setPos(false)} outbox={outbox} tables={floor.tables.data ?? []} />
      <OrderDialog dialog={dialog} onClose={() => setDialog(null)} cashier={c} />
      <ShiftModal open={panel === 'shift'} onClose={() => setPanel(null)} cashier={c} />
      <Modal open={panel === 'drivers'} onClose={() => setPanel(null)} title={t('drivers')}>
        {!c.drivers.data ? <Loading /> : !c.drivers.data.length ? <Empty /> : c.drivers.data.map((d) => (
          <div key={d.driverId} className="panel">
            <h3>{d.name}</h3>
            <p>{t('openOrders')}: {d.openOrders} · {t('unsettled')}: <em>{money(d.unsettled)}</em></p>
            <button className="key black" disabled={!d.unsettledCount || action.busy} onClick={() => void action.run(async () => { await api('/delivery/settle', { driverId: d.driverId }); await c.drivers.reload(); }, t('saved'))}>{t('settle')}</button>
          </div>
        ))}
      </Modal>
    </main>
  );
}

function Ticket({ order, onAction, busy }: { order: OrderView; onAction: (id: OrderAction['id']) => void; busy: boolean }) {
  const { can } = useStaff();
  const { t, name, money } = useLang();
  const now = useNow(10_000);
  const where = order.tableLabel ? `${t('table')} ${order.tableLabel}` : order.type === 'DELIVERY' ? `${t('delivery')} · ${order.zone ? name(order.zone) : ''}` : t('takeaway');
  return (
    <motion.article layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.18 }}
      className={`order st-${order.status}`} data-testid="order-card" data-number={order.number} data-status={order.status}>
      <header><strong>{order.number}</strong><div><b>{where}</b><small>{t(`st_${order.status}`)} · {elapsed(order.createdAt, now).minutes}′</small></div></header>
      {order.status === 'PENDING' && !order.sessionVerified && <p className="sticker red">{t('unverified')}</p>}
      {order.customerName && <p>{order.customerName} · <span dir="ltr">{order.customerPhone}</span>{order.address && ` · ${order.address}`}</p>}
      <ul>{order.items.map((i) => <li key={i.id}><span className="count">{i.qty}</span><span>{name(i)}{(i.modifiers.length > 0 || i.note) && <small>{[...i.modifiers.map(name), i.note].filter(Boolean).join('، ')}</small>}</span></li>)}</ul>
      {order.note && <p className="flag yellow">{order.note}</p>}
      {order.driverName && <p>{t('driver')}: <b>{order.driverName}</b></p>}
      <p className="spread"><em className="huge-money">{money(order.total)}</em>{order.paid > 0 && <span className="sticker green">{t('paid')} {money(order.paid)}</span>}</p>
      <footer>
        {orderActions(order, can).map((a) => (
          <button key={a.id} className={`key${a.tone === 'primary' ? ' red' : ''}`} disabled={busy} data-testid={a.id} onClick={() => onAction(a.id)}>{t(a.label)}</button>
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
      body = <label className="box">{t('reason')}<textarea data-testid="reason" value={text} onChange={(e) => setText(e.target.value)} /></label>;
      footer = <button className="key red big grow" data-testid="confirm" disabled={!text.trim() || action.busy} onClick={() => void submit(dialog.id, { reason: text })}>{t('confirm')}</button>;
    } else if (dialog.id === 'pay' || dialog.id === 'refund') {
      body = (
        <>
          <BillRows bill={order} />
          <label className="box">{t('amount')}<input className="big-input" inputMode="decimal" dir="ltr" data-testid="amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          {dialog.id === 'pay' && (
            <div className="spread">
              <b>{t('splitBill')}</b>
              <Stepper value={parts} onChange={(n) => { const p = Math.min(20, Math.max(1, n)); setParts(p); setAmount(String(splitEvenly(order.total - order.paid, p)[0]! / 100)); }} />
            </div>
          )}
          <div className="pair" role="group" aria-label={t('method')}>
            {PAYMENT_METHODS.filter((m) => m !== 'ONLINE_DEMO').map((m) => <button key={m} className="toggle" aria-pressed={method === m} onClick={() => setMethod(m)}>{t(`m_${m}`)}</button>)}
          </div>
          {dialog.id === 'refund' && <label className="box">{t('reason')}<input data-testid="reason" value={text} onChange={(e) => setText(e.target.value)} /></label>}
        </>
      );
      footer = (
        <button className="key red big grow" data-testid="confirm" disabled={!value || action.busy || (dialog.id === 'refund' && !text.trim())}
          onClick={() => void submit(dialog.id === 'pay' ? 'payments' : 'refunds', dialog.id === 'pay' ? { amount: value, method, idempotencyKey: `${key}-${order.paid}` } : { amount: value, method, reason: text })}>
          {titles[dialog.id]} {value ? money(value) : ''}
        </button>
      );
    } else if (dialog.id === 'discount') {
      body = (
        <>
          <div className="pair">
            <button className="toggle" aria-pressed={kind === 'PERCENT'} onClick={() => setKind('PERCENT')}>{t('percent')}</button>
            <button className="toggle" aria-pressed={kind === 'FIXED'} onClick={() => setKind('FIXED')}>{t('fixed')}</button>
          </div>
          <label className="box">{t('value')}<input inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="box">{t('reason')}<input value={text} onChange={(e) => setText(e.target.value)} /></label>
        </>
      );
      footer = <button className="key red big grow" disabled={value === null || !text.trim() || action.busy} onClick={() => void submit('discount', { type: kind, value, reason: text })}>{t('confirm')}</button>;
    } else if (dialog.id === 'assign') {
      body = <div className="picks">{cashier.drivers.data?.map((d) => (
        <button key={d.driverId} className="pick" data-testid="driver-choice" aria-pressed={order.driverId === d.driverId} onClick={() => void submit('assign', { driverId: d.driverId })}>
          <b>{d.name}</b><small>{t('openOrders')}: {d.openOrders}</small>
        </button>
      )) ?? <Loading />}</div>;
    } else if (dialog.id === 'print') {
      body = <><OrderLines order={order} /><BillRows bill={order} /><Receipt order={order} title={name} /></>;
      footer = <button className="key black big grow" onClick={() => {
        document.body.classList.add('print-receipt');
        window.addEventListener('afterprint', () => document.body.classList.remove('print-receipt'), { once: true });
        window.print();
      }}>{t('print')}</button>;
    }
  }
  return (
    <Modal open={!!dialog} onClose={onClose} title={order ? `${titles[dialog!.id as keyof typeof titles]} · #${order.number}` : ''} footer={footer}>{body}</Modal>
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

function ShiftModal({ open, onClose, cashier }: { open: boolean; onClose: () => void; cashier: ReturnType<typeof useCashier> }) {
  const { api } = useStaff();
  const { t, money, time } = useLang();
  const action = useAction();
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<number | null>(null);
  const shift = cashier.shift.data?.shift;
  const value = parsePounds(amount);
  const run = (fn: () => Promise<unknown>) => action.run(async () => { await fn(); setAmount(''); await cashier.shift.reload(); }, t('saved'));
  return (
    <Modal open={open} onClose={() => { setResult(null); onClose(); }} title={t('shift')}>
      {!cashier.shift.data ? <Loading /> : (
        <>
          {result !== null && <p className="flag yellow">{t('difference')}: <b>{money(result)}</b></p>}
          {shift ? (
            <>
              <p>{shift.userName} · {time(shift.openedAt)}</p>
              <table className="slip-table"><tbody>
                <tr><th>{t('openingCash')}</th><td>{money(shift.openingCash)}</td></tr>
                {(['CASH', 'CARD', 'WALLET'] as const).map((m) => <tr key={m}><th>{t(`m_${m}`)}</th><td>{money(shift.totals[m])}</td></tr>)}
                <tr className="total"><th>{t('expectedCash')}</th><td>{money(shift.expectedCash)}</td></tr>
              </tbody></table>
              <label className="box">{t('countedCash')}<input className="big-input" inputMode="decimal" data-testid="counted-cash" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <button className="key red big" disabled={value === null || action.busy} onClick={() => void run(async () => {
                const closed = await api<{ difference: number }>('/shifts/close', { countedCash: value });
                setResult(closed.difference);
              })}>{t('closeShift')}</button>
            </>
          ) : (
            <>
              <p>{t('noShift')}</p>
              <label className="box">{t('openingCash')}<input className="big-input" inputMode="decimal" data-testid="opening-cash" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              <button className="key black big" data-testid="open-shift" disabled={value === null || action.busy} onClick={() => void run(async () => { await api('/shifts/open', { openingCash: value }); setResult(null); })}>{t('openShift')}</button>
            </>
          )}
        </>
      )}
    </Modal>
  );
}
