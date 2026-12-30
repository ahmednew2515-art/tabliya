'use client';
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { elapsed, useAction, useKitchen, useLang, useNow, useStaff } from '@tabliya/api-client';
import { StaffScreen } from '@/components/staff';
import { Failed, Loading, Modal } from '@/components/ui';

export default function KitchenPage() {
  return <StaffScreen permission="kitchen.use" screen="kitchen" path="/kitchen"><Kitchen /></StaffScreen>;
}

const TITLES = { new: 'newCol', cooking: 'cookingCol', ready: 'readyCol' } as const;

/** The whole ticket is one big target: a greasy thumb cannot miss it. */
function Kitchen() {
  const k = useKitchen();
  const { can } = useStaff();
  const { t, name } = useLang();
  const now = useNow();
  const action = useAction();
  const [tab, setTab] = useState<keyof typeof TITLES>('new');
  const [soldOut, setSoldOut] = useState(false);
  const move = (id: string, to: 'PREPARING' | 'READY') => action.run(async () => { await k.advance(id, to); await k.orders.reload(); });

  return (
    <main className="page wide stack">
      <div className="spread">
        <div className="wrap">
          <button className="toggle" aria-pressed={!k.station} onClick={() => k.setStation('')}>{t('allStations')}</button>
          {k.stations.data?.map((s) => <button key={s.id} className="toggle" aria-pressed={k.station === s.id} onClick={() => k.setStation(s.id)}>{name(s)}</button>)}
        </div>
        {(can('items.soldout') || can('menu.manage')) && <button className="key black" data-testid="sold-out-panel" onClick={() => setSoldOut(true)}>{t('soldOutPanel')}</button>}
      </div>
      {k.orders.error && !k.orders.data ? <Failed error={k.orders.error} retry={k.orders.reload} /> : !k.orders.data ? <Loading /> : (
        <>
          <div className="pair narrow-only" role="tablist">
            {k.columns.map((c) => <button key={c.key} role="tab" className="toggle" aria-selected={tab === c.key} aria-pressed={tab === c.key} onClick={() => setTab(c.key)}>{t(TITLES[c.key])} ({c.tickets.length})</button>)}
          </div>
          <div className="stations">
            {k.columns.map((c) => (
              <section key={c.key} className={`station ${c.key}${tab === c.key ? ' active' : ''}`}>
                <h2>{t(TITLES[c.key])}<span>{c.tickets.length}</span></h2>
                {!c.tickets.length && <p className="center">{t('noTickets')}</p>}
                <AnimatePresence initial={false}>
                  {c.tickets.map(({ order: o, items, since }) => {
                    const time = elapsed(since, now);
                    const late = c.key !== 'ready' && time.minutes >= k.lateAfter;
                    return (
                      <motion.article key={o.id} layout initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.85 }} transition={{ duration: 0.18 }}
                        className={`bon${late ? ' late' : ''}`} data-testid="ticket" data-number={o.number} data-column={c.key}>
                        <header><strong>{o.number}</strong><b>{o.tableLabel ? `${t('table')} ${o.tableLabel}` : t(o.type === 'DELIVERY' ? 'delivery' : 'takeaway')}</b><time dir="ltr">{time.label}</time></header>
                        {late && <p className="sticker red">{t('late')}</p>}
                        <ul>
                          {items.map((i) => (
                            <li key={i.id} className={i.status === 'READY' ? 'done' : ''}>
                              <span className="count">{i.qty}</span>
                              <span>{name(i)}{(i.modifiers.length > 0 || i.note) && <small>{[...i.modifiers.map(name), i.note].filter(Boolean).join('، ')}</small>}</span>
                            </li>
                          ))}
                        </ul>
                        {o.note && <p className="flag yellow">{o.note}</p>}
                        {c.key === 'new' && <button className="key yellow huge-key" data-testid="start" disabled={action.busy} onClick={() => void move(o.id, 'PREPARING')}>{t('startCooking')}</button>}
                        {c.key === 'cooking' && <button className="key green huge-key" data-testid="ready" disabled={action.busy} onClick={() => void move(o.id, 'READY')}>{t('markReady')}</button>}
                      </motion.article>
                    );
                  })}
                </AnimatePresence>
              </section>
            ))}
          </div>
        </>
      )}
      <Modal open={soldOut} onClose={() => setSoldOut(false)} title={t('soldOutPanel')}>
        {!k.menu.data ? <Loading /> : (
          <div className="picks">
            {k.menu.data.items.filter((i) => i.active && (!k.station || i.stationId === k.station)).map((i) => (
              <button key={i.id} className="pick" aria-pressed={!i.available} disabled={action.busy} data-testid={`soldout-${i.nameEn}`}
                onClick={() => void action.run(() => k.setAvailable(i.id, !i.available))}>
                <b>{name(i)}</b><small>{t(i.available ? 'available' : 'soldOut')}</small>
              </button>
            ))}
          </div>
        )}
      </Modal>
    </main>
  );
}
