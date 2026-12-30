'use client';
import { useAction, useDriver, useLang } from '@tabliya/api-client';
import type { OrderView } from '@tabliya/contracts';
import { StaffScreen } from '@/components/staff';
import { Empty, Failed, Loading } from '@/components/ui';

export default function DriverPage() {
  return <StaffScreen permission="delivery.drive" screen="drivers" path="/driver"><Driver /></StaffScreen>;
}

function Driver() {
  const d = useDriver();
  const { t, name, money } = useLang();
  const action = useAction();

  const card = (o: OrderView) => (
    <article key={o.id} className="panel run" data-testid="delivery-card" data-number={o.number}>
      <header className="spread"><strong className="run-number">{o.number}</strong><span className="sticker">{t(`st_${o.status}`)}</span></header>
      <div className="address"><h3>{o.address}</h3><p className="quiet">{o.zone && name(o.zone)} · {o.customerName}</p></div>
      <p className="quiet">{o.items.map((i) => `${i.qty}× ${name(i)}`).join(' · ')}</p>
      <div className="spread"><span>{t('collect')}</span><span className="huge-money">{money(Math.max(0, o.total - o.paid))}</span></div>
      <div className="pair">
        {o.customerPhone && <a className="key" href={`tel:${o.customerPhone}`}>{t('callCustomer')}</a>}
        {o.status === 'READY' && <button className="key red" data-testid="out" disabled={action.busy} onClick={() => void action.run(() => d.out(o.id))}>{t('claimOut')}</button>}
        {o.status === 'OUT_FOR_DELIVERY' && <button className="key red" data-testid="delivered" disabled={action.busy} onClick={() => void action.run(() => d.delivered(o.id))}>{t('arrived')}</button>}
      </div>
    </article>
  );

  return (
    <main className="page stack">
      <section className="purse">
        <span>{t('withYou')}</span>
        <strong data-testid="cash-on-you">{money(d.unsettled)}</strong>
        <small>{t('deliveredToday')}: {d.done.length}</small>
      </section>
      {d.data.error && !d.data.data ? <Failed error={d.data.error} retry={d.data.reload} /> : !d.data.data ? <Loading /> : (
        <>
          <h2>{t('myDeliveries')}</h2>
          {!d.active.length && <Empty />}
          {d.active.map(card)}
          {d.done.length > 0 && (
            <>
              <h2>{t('deliveredToday')}</h2>
              <ul>{d.done.map((o) => <li key={o.id} className="row-line"><span className="grow">#{o.number} · {o.customerName}</span><span className="money">{money(o.total)}</span></li>)}</ul>
            </>
          )}
        </>
      )}
    </main>
  );
}
