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
    <article key={o.id} className="card ticket" data-testid="delivery-card" data-number={o.number}>
      <header><span className="num">#{o.number}</span><span className="tag gold">{t(`st_${o.status}`)}</span></header>
      <p><b>{o.customerName}</b> · {o.zone && name(o.zone)}</p>
      <p>{o.address}</p>
      <ul>{o.items.map((i) => <li key={i.id}><b>×{i.qty}</b>{name(i)}</li>)}</ul>
      <p className="row between"><span>{t('collect')}</span><span className="price">{money(Math.max(0, o.total - o.paid))}</span></p>
      <div className="row">
        {o.customerPhone && <a className="btn grow" href={`tel:${o.customerPhone}`}>{t('callCustomer')}</a>}
        {o.status === 'READY' && <button className="btn solid grow" data-testid="out" disabled={action.busy} onClick={() => void action.run(() => d.out(o.id))}>{t('claimOut')}</button>}
        {o.status === 'OUT_FOR_DELIVERY' && <button className="btn primary grow" data-testid="delivered" disabled={action.busy} onClick={() => void action.run(() => d.delivered(o.id))}>{t('arrived')}</button>}
      </div>
    </article>
  );

  return (
    <main className="page stack">
      <div className="kpis">
        <div className="kpi hero-kpi"><span>{t('withYou')}</span><strong data-testid="cash-on-you">{money(d.unsettled)}</strong></div>
        <div className="kpi"><span>{t('deliveredToday')}</span><strong>{d.done.length}</strong></div>
      </div>
      {d.data.error && !d.data.data ? <Failed error={d.data.error} retry={d.data.reload} /> : !d.data.data ? <Loading /> : (
        <>
          <h2>{t('myDeliveries')}</h2>
          {!d.active.length && <Empty />}
          {d.active.map(card)}
          {d.done.length > 0 && <h2>{t('deliveredToday')}</h2>}
          {d.done.map((o) => (
            <div key={o.id} className="line"><span className="grow">#{o.number} · {o.customerName}</span><span>{money(o.total)}</span></div>
          ))}
        </>
      )}
    </main>
  );
}
