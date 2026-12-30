'use client';
import { use, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { billShares, Live, useAction, useLang, usePush, useSeat, useTable } from '@tabliya/api-client';
import type { MenuItem, SessionView, TableJoin } from '@tabliya/contracts';
import { Assistant, ItemSheet, MenuList, useFly } from '@/components/menu';
import { BillRows, OrderLines, RatingForm, Track } from '@/components/order';
import { Bell, Dish, Empty, Failed, LangButton, Loading, Logo, Offline, Sheet, Stepper } from '@/components/ui';

export default function TablePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const table = useTable(token);
  const { t } = useLang();
  if (table.error) return <main className="page"><Failed error={table.error} retry={table.retry} /><p className="muted" style={{ textAlign: 'center' }}>{t('badQr')}</p></main>;
  if (!table.join) return <Loading />;
  return (
    <Live key={table.join.token} auth={{ token: table.join.token }}>
      <Seat join={table.join} rejoin={table.rejoin} />
    </Live>
  );
}

function Seat({ join, rejoin }: { join: TableJoin; rejoin: () => void }) {
  const seat = useSeat(join);
  const { t, name, money } = useLang();
  const push = usePush('/session/push', join.token);
  const action = useAction();
  const fly = useFly();
  const [item, setItem] = useState<MenuItem | null>(null);
  const [view, setView] = useState<'cart' | 'orders' | 'assistant' | null>(null);
  const [note, setNote] = useState('');
  const [coupon, setCoupon] = useState('');
  const session = seat.session.data;
  const closed = session?.status === 'CLOSED';

  return (
    <>
      <header className="topbar">
        <Logo />
        <div className="title"><h1>{name(join.restaurant)}</h1><p className="muted">{t('table')} {session?.tableLabel ?? join.tableLabel} · {join.guestName}</p></div>
        <Bell base="/session" token={join.token} push={push} />
        <LangButton />
      </header>
      <Offline />
      <main className="page">
        {closed && (
          <div className="card stack" style={{ marginBottom: 16 }}>
            <h2>{t('sessionClosed')}</h2>
            {session.orders.filter((o) => o.status === 'PAID' || o.status === 'SERVED').slice(0, 1).map((o) => (
              <RatingForm key={o.id} done={o.rated} onSend={(s, c) => action.run(() => seat.rate(o.id, s, c))} />
            ))}
            <button className="btn primary" onClick={rejoin}>{t('newOrder')}</button>
          </div>
        )}
        {seat.menu.error ? <Failed error={seat.menu.error} retry={seat.menu.reload} />
          : !seat.menu.data ? <Loading /> : <MenuList menu={seat.menu.data} onPick={setItem} />}
      </main>

      {!closed && (
        <nav className="dock">
          <button className="btn" onClick={() => setView('assistant')}>{t('stuck')}</button>
          <button className="btn primary big" data-testid="open-cart" onClick={() => setView('cart')}>
            <span>{t('cart')} <motion.span key={seat.itemCount} initial={{ scale: 1.5 }} animate={{ scale: 1 }} className="tag gold">{seat.itemCount}</motion.span></span>
            <span className="price">{money(seat.cart.data?.total ?? 0)}</span>
          </button>
          <button className="btn solid" data-testid="open-orders" onClick={() => setView('orders')}>{t('myOrders')}</button>
        </nav>
      )}
      {fly.layer}

      <ItemSheet item={item} onClose={() => setItem(null)} busy={action.busy} onAdd={async (line, image) => {
        fly.fly(image);
        await action.run(() => seat.add(line));
        setItem(null);
      }} />

      {seat.menu.data && (
        <Assistant slug={join.restaurant.slug} menu={seat.menu.data} open={view === 'assistant'} onClose={() => setView(null)}
          onAdd={(lines) => action.run(async () => { for (const l of lines) await seat.add(l); })} />
      )}

      <Sheet
        open={view === 'cart'} onClose={() => setView(null)} title={t('sharedCart')}
        footer={!!seat.cart.data?.lines.length && (
          <button className="btn primary big grow" data-testid="send-order" disabled={action.busy} onClick={async () => {
            const order = await action.run(() => seat.submit(note || undefined, coupon.trim()), t('orderSent'));
            if (order) { setNote(''); setCoupon(''); setView('orders'); }
          }}>{action.busy ? t('sending') : `${t('sendOrder')} · ${money(seat.cart.data.total)}`}</button>
        )}
      >
        {seat.cart.error ? <Failed error={seat.cart.error} retry={seat.cart.reload} />
          : !seat.cart.data ? <Loading />
          : !seat.cart.data.lines.length ? <Empty text={t('emptyCart')} />
          : (
            <>
              <ul>
                <AnimatePresence initial={false}>
                  {seat.cart.data.lines.map((l) => (
                    <motion.li key={l.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 40 }} className="line">
                      <Dish id={seat.menu.data?.items.find((i) => i.id === l.itemId)?.imageId ?? null} alt="" className="thumb" />
                      <span className="grow">
                        <b>{name(l)}</b>
                        <span className="muted" style={{ display: 'block' }}>{l.guestId === join.guestId ? t('you') : l.guestName}{l.note && ` · ${l.note}`}</span>
                        <span className="price">{money(l.total)}</span> {!l.available && <span className="tag red">{t('soldOut')}</span>}
                      </span>
                      <Stepper value={l.qty} min={0} onChange={(n) => void action.run(() => seat.setQty(l.id, n))} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <label className="field">{t('note')}<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
              <label className="field">{t('couponCode')}<input value={coupon} maxLength={20} dir="ltr" onChange={(e) => setCoupon(e.target.value.toUpperCase())} /></label>
              <BillRows bill={seat.cart.data} />
            </>
          )}
      </Sheet>

      <Sheet open={view === 'orders'} onClose={() => setView(null)} title={t('myOrders')}>
        {!session ? <Loading /> : <Orders session={session} seat={seat} />}
      </Sheet>
    </>
  );
}

function Orders({ session, seat }: { session: SessionView; seat: ReturnType<typeof useSeat> }) {
  const { t, money } = useLang();
  const action = useAction();
  const [split, setSplit] = useState<'equal' | 'person' | null>(null);
  const [people, setPeople] = useState(2);
  const shares = billShares(session, people);
  return (
    <>
      <div className="row">
        <button className="btn grow" data-testid="call-waiter" disabled={session.openCalls.includes('WAITER') || action.busy} onClick={() => void action.run(() => seat.call('WAITER'), t('calledWaiter'))}>
          {session.openCalls.includes('WAITER') ? t('calledWaiter') : t('callWaiter')}
        </button>
        <button className="btn solid grow" data-testid="ask-bill" disabled={session.openCalls.includes('BILL') || action.busy} onClick={() => void action.run(() => seat.call('BILL'), t('billAsked'))}>
          {session.openCalls.includes('BILL') ? t('billAsked') : t('askBill')}
        </button>
      </div>
      {!session.orders.length && <Empty />}
      {session.orders.map((o) => (
        <article key={o.id} className="card stack">
          <header className="row between"><h3>{t('orderNo', { n: o.number })}</h3><span className="tag gold">{t(`st_${o.status}`)}</span></header>
          <Track order={o} />
          <OrderLines order={o} />
          <BillRows bill={o} />
        </article>
      ))}
      {session.total > 0 && (
        <section className="card stack">
          <div className="row between"><h3>{t('splitBill')}</h3><span className="price">{t('remaining')}: {money(session.remaining)}</span></div>
          <div className="row">
            <button className="chip" aria-pressed={split === 'equal'} onClick={() => setSplit('equal')}>{t('equally')}</button>
            <button className="chip" aria-pressed={split === 'person'} onClick={() => setSplit('person')}>{t('byPerson')}</button>
          </div>
          {split === 'equal' && (
            <>
              <div className="row between"><span>{t('people')}</span><Stepper value={people} onChange={(n) => setPeople(Math.min(30, Math.max(1, n)))} /></div>
              <p>{t('perPerson')}: <b className="price">{money(shares.equal[0] ?? 0)}</b></p>
            </>
          )}
          {split === 'person' && <ul>{shares.byGuest.map((g) => <li key={g.name} className="line"><span className="grow">{g.name}</span><span className="price">{money(g.amount)}</span></li>)}</ul>}
          {session.remaining > 0 && session.orders.some((o) => ['ACCEPTED', 'PREPARING', 'READY', 'SERVED'].includes(o.status)) && (
            <>
              <button className="btn primary" disabled={action.busy} data-testid="pay-demo"
                onClick={() => void action.run(() => seat.payDemo(split === 'equal' ? Math.min(shares.equal[0] ?? session.remaining, session.remaining) : session.remaining), t('saved'))}>
                {t('payDemo')} · {money(split === 'equal' ? shares.equal[0] ?? 0 : session.remaining)}
              </button>
              <p className="hint">{t('demoNotice')}</p>
            </>
          )}
        </section>
      )}
    </>
  );
}
