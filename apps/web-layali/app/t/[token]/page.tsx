'use client';
import { use, useState } from 'react';
import { motion } from 'motion/react';
import { billShares, Live, useAction, useLang, usePush, useSeat, useTable } from '@tabliya/api-client';
import type { MenuItem, SessionView, TableJoin } from '@tabliya/contracts';
import { Assistant, DishPage, MenuStage } from '@/components/menu';
import { BillRows, OrderLines, RatingForm, Track } from '@/components/order';
import { Bell, Empty, Failed, LangButton, Loading, Logo, Offline, Panel, Shot, Stepper } from '@/components/ui';

export default function TablePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const table = useTable(token);
  const { t } = useLang();
  if (table.error) return <main className="column"><Failed error={table.error} retry={table.retry} /><p className="soft center">{t('badQr')}</p></main>;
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
  const [item, setItem] = useState<MenuItem | null>(null);
  const [view, setView] = useState<'cart' | 'orders' | 'assistant' | null>(null);
  const [note, setNote] = useState('');
  const [coupon, setCoupon] = useState('');
  const session = seat.session.data;
  const closed = session?.status === 'CLOSED';

  return (
    <div className="screen">
      <header className="bar">
        <Logo />
        <div className="bar-title"><h1>{name(join.restaurant)}</h1><p>{t('table')} {session?.tableLabel ?? join.tableLabel} · {join.guestName}</p></div>
        <Bell base="/session" token={join.token} push={push} />
        <LangButton />
      </header>
      <Offline />
      {closed ? (
        <main className="column stack">
          <h2>{t('sessionClosed')}</h2>
          {session.orders.filter((o) => o.status === 'PAID' || o.status === 'SERVED').slice(0, 1).map((o) => (
            <RatingForm key={o.id} done={o.rated} onSend={(s, c) => action.run(() => seat.rate(o.id, s, c))} />
          ))}
          <button className="cta" onClick={rejoin}>{t('newOrder')}</button>
        </main>
      ) : seat.menu.error ? <Failed error={seat.menu.error} retry={seat.menu.reload} />
        : !seat.menu.data ? <Loading /> : <MenuStage menu={seat.menu.data} onPick={setItem} />}

      {!closed && (
        <nav className="pillbar">
          <button onClick={() => setView('assistant')}>{t('stuck')}</button>
          <button className="main" data-testid="open-cart" onClick={() => setView('cart')}>
            {t('cart')}
            <motion.span className="pip inline" key={seat.itemCount} initial={{ scale: 1.6 }} animate={{ scale: 1 }}>{seat.itemCount}</motion.span>
            <span className="money">{money(seat.cart.data?.total ?? 0)}</span>
          </button>
          <button data-testid="open-orders" onClick={() => setView('orders')}>{t('myOrders')}</button>
        </nav>
      )}

      <DishPage item={item} onClose={() => setItem(null)} busy={action.busy} onAdd={async (line) => {
        await action.run(() => seat.add(line));
        setItem(null);
      }} />

      {seat.menu.data && (
        <Assistant slug={join.restaurant.slug} menu={seat.menu.data} open={view === 'assistant'} onClose={() => setView(null)}
          onAdd={(lines) => action.run(async () => { for (const l of lines) await seat.add(l); })} />
      )}

      <Panel open={view === 'cart'} onClose={() => setView(null)} title={t('sharedCart')}
        footer={!!seat.cart.data?.lines.length && (
          <button className="cta grow" data-testid="send-order" disabled={action.busy} onClick={async () => {
            const order = await action.run(() => seat.submit(note || undefined, coupon.trim()), t('orderSent'));
            if (order) { setNote(''); setCoupon(''); setView('orders'); }
          }}>{action.busy ? t('sending') : `${t('sendOrder')} · ${money(seat.cart.data.total)}`}</button>
        )}>
        {seat.cart.error ? <Failed error={seat.cart.error} retry={seat.cart.reload} />
          : !seat.cart.data ? <Loading />
          : !seat.cart.data.lines.length ? <Empty text={t('emptyCart')} />
          : (
            <>
              <ul>
                {seat.cart.data.lines.map((l) => (
                  <li key={l.id} className="entry">
                    <Shot id={seat.menu.data?.items.find((i) => i.id === l.itemId)?.imageId ?? null} alt="" className="mini" />
                    <span className="grow">
                      <b>{name(l)}</b>
                      <small>{l.guestId === join.guestId ? t('you') : l.guestName}{l.note && ` · ${l.note}`}</small>
                      <span className="money">{money(l.total)}</span> {!l.available && <span className="pill red">{t('soldOut')}</span>}
                    </span>
                    <Stepper value={l.qty} min={0} onChange={(n) => void action.run(() => seat.setQty(l.id, n))} />
                  </li>
                ))}
              </ul>
              <label className="input">{t('note')}<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
              <label className="input">{t('couponCode')}<input value={coupon} maxLength={20} dir="ltr" onChange={(e) => setCoupon(e.target.value.toUpperCase())} /></label>
              <BillRows bill={seat.cart.data} />
            </>
          )}
      </Panel>

      <Panel open={view === 'orders'} onClose={() => setView(null)} title={t('myOrders')}>
        {!session ? <Loading /> : <Orders session={session} seat={seat} />}
      </Panel>
    </div>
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
      <div className="duo">
        <button className="ghost" data-testid="call-waiter" disabled={session.openCalls.includes('WAITER') || action.busy} onClick={() => void action.run(() => seat.call('WAITER'), t('calledWaiter'))}>
          {session.openCalls.includes('WAITER') ? t('calledWaiter') : t('callWaiter')}
        </button>
        <button className="ghost" data-testid="ask-bill" disabled={session.openCalls.includes('BILL') || action.busy} onClick={() => void action.run(() => seat.call('BILL'), t('billAsked'))}>
          {session.openCalls.includes('BILL') ? t('billAsked') : t('askBill')}
        </button>
      </div>
      {!session.orders.length && <Empty />}
      {session.orders.map((o) => (
        <article key={o.id} className="slab">
          <h3>{t('orderNo', { n: o.number })}</h3>
          <Track order={o} />
          <OrderLines order={o} />
          <BillRows bill={o} />
        </article>
      ))}
      {session.total > 0 && (
        <section className="slab">
          <div className="line-row between"><h3>{t('splitBill')}</h3><span className="money">{t('remaining')}: {money(session.remaining)}</span></div>
          <div className="duo">
            <button className="seg" aria-pressed={split === 'equal'} onClick={() => setSplit('equal')}>{t('equally')}</button>
            <button className="seg" aria-pressed={split === 'person'} onClick={() => setSplit('person')}>{t('byPerson')}</button>
          </div>
          {split === 'equal' && (
            <>
              <div className="line-row between"><span>{t('people')}</span><Stepper value={people} onChange={(n) => setPeople(Math.min(30, Math.max(1, n)))} /></div>
              <p>{t('perPerson')}: <b className="money">{money(shares.equal[0] ?? 0)}</b></p>
            </>
          )}
          {split === 'person' && <ul>{shares.byGuest.map((g) => <li key={g.name} className="entry"><span className="grow">{g.name}</span><span className="money">{money(g.amount)}</span></li>)}</ul>}
          {session.remaining > 0 && session.orders.some((o) => ['ACCEPTED', 'PREPARING', 'READY', 'SERVED'].includes(o.status)) && (
            <>
              <button className="cta" disabled={action.busy} data-testid="pay-demo"
                onClick={() => void action.run(() => seat.payDemo(split === 'equal' ? Math.min(shares.equal[0] ?? session.remaining, session.remaining) : session.remaining), t('saved'))}>
                {t('payDemo')} · {money(split === 'equal' ? shares.equal[0] ?? 0 : session.remaining)}
              </button>
              <p className="notice">{t('demoNotice')}</p>
            </>
          )}
        </section>
      )}
    </>
  );
}
