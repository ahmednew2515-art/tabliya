'use client';
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { elapsed, useAction, useKitchen, useLang, useNow, useStaff } from '@tabliya/api-client';
import { StaffScreen } from '@/components/staff';
import { Empty, Failed, Loading, Sheet } from '@/components/ui';

export default function KitchenPage() {
  return <StaffScreen permission="kitchen.use" screen="kitchen" path="/kitchen"><Kitchen /></StaffScreen>;
}

const TITLES = { new: 'newCol', cooking: 'cookingCol', ready: 'readyCol' } as const;

function Kitchen() {
  const k = useKitchen();
  const { can } = useStaff();
  const { t, name } = useLang();
  const now = useNow();
  const action = useAction();
  const [tab, setTab] = useState<keyof typeof TITLES>('new');
  const [soldOut, setSoldOut] = useState(false);

  return (
    <main className="page wide stack">
      <div className="row between">
        <div className="scroller grow">
          <button className="chip" aria-pressed={!k.station} onClick={() => k.setStation('')}>{t('allStations')}</button>
          {k.stations.data?.map((s) => <button key={s.id} className="chip" aria-pressed={k.station === s.id} onClick={() => k.setStation(s.id)}>{name(s)}</button>)}
        </div>
        {(can('items.soldout') || can('menu.manage')) && <button className="btn" data-testid="sold-out-panel" onClick={() => setSoldOut(true)}>{t('soldOutPanel')}</button>}
      </div>
      {k.orders.error && !k.orders.data ? <Failed error={k.orders.error} retry={k.orders.reload} /> : !k.orders.data ? <Loading /> : (
        <>
          <div className="scroller only-narrow" role="tablist">
            {k.columns.map((c) => <button key={c.key} role="tab" className="chip" aria-selected={tab === c.key} aria-pressed={tab === c.key} onClick={() => setTab(c.key)}>{t(TITLES[c.key])} ({c.tickets.length})</button>)}
          </div>
          <div className="board" style={{ ['--cols' as string]: 3 }}>
            {k.columns.map((c) => (
              <section key={c.key} className={tab === c.key ? 'active' : ''}>
                <h2>{t(TITLES[c.key])} <span className="count">{c.tickets.length}</span></h2>
                {!c.tickets.length && <Empty text={t('noTickets')} />}
                <AnimatePresence initial={false}>
                  {c.tickets.map(({ order: o, items, since }) => {
                    const time = elapsed(since, now);
                    const late = c.key !== 'ready' && time.minutes >= k.lateAfter;
                    return (
                      <motion.article key={o.id} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
                        className={`card ticket${late ? ' late' : ''}`} data-testid="ticket" data-number={o.number} data-column={c.key}>
                        <header>
                          <span className="num">#{o.number}</span>
                          <span className={`tag ${late ? 'red' : 'gold'}`} dir="ltr">{late ? `${t('late')} ` : ''}{time.label}</span>
                        </header>
                        <b>{o.tableLabel ? `${t('table')} ${o.tableLabel}` : t(o.type === 'DELIVERY' ? 'delivery' : 'takeaway')}</b>
                        <ul>
                          {items.map((i) => (
                            <li key={i.id} className={i.status === 'READY' ? 'ready' : ''}>
                              <b>×{i.qty}</b>{name(i)}
                              {(i.modifiers.length > 0 || i.note) && <small>{[...i.modifiers.map(name), i.note].filter(Boolean).join('، ')}</small>}
                            </li>
                          ))}
                        </ul>
                        {o.note && <p className="hint">{o.note}</p>}
                        {c.key === 'new' && <button className="btn solid" data-testid="start" disabled={action.busy} onClick={() => void action.run(async () => { await k.advance(o.id, 'PREPARING'); await k.orders.reload(); })}>{t('startCooking')}</button>}
                        {c.key === 'cooking' && <button className="btn primary" data-testid="ready" disabled={action.busy} onClick={() => void action.run(async () => { await k.advance(o.id, 'READY'); await k.orders.reload(); })}>{t('markReady')}</button>}
                      </motion.article>
                    );
                  })}
                </AnimatePresence>
              </section>
            ))}
          </div>
        </>
      )}
      <Sheet open={soldOut} onClose={() => setSoldOut(false)} title={t('soldOutPanel')}>
        {!k.menu.data ? <Loading /> : k.menu.data.items.filter((i) => i.active && (!k.station || i.stationId === k.station)).map((i) => (
          <button key={i.id} className="choice" aria-pressed={!i.available} disabled={action.busy} data-testid={`soldout-${i.nameEn}`}
            onClick={() => void action.run(() => k.setAvailable(i.id, !i.available))}>
            <span>{name(i)}</span><span className={`tag ${i.available ? 'green' : 'red'}`}>{t(i.available ? 'available' : 'soldOut')}</span>
          </button>
        ))}
      </Sheet>
    </main>
  );
}
