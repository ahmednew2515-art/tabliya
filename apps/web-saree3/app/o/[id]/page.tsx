'use client';
import { use } from 'react';
import Link from 'next/link';
import { Live, useAction, useLang, usePush, useTracking } from '@tabliya/api-client';
import { BillRows, OrderLines, RatingForm, Track } from '@/components/order';
import { Bell, Empty, Failed, LangButton, Loading, Logo, Offline } from '@/components/ui';

export default function TrackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const track = useTracking(id);
  if (track.tracked === undefined) return <Loading />;
  if (!track.tracked) return <main className="page"><Empty /></main>;
  return <Live auth={{ token: track.token }}><Tracking id={id} /></Live>;
}

function Tracking({ id }: { id: string }) {
  const track = useTracking(id);
  const { t } = useLang();
  const action = useAction();
  const push = usePush('/track/push', track.token);
  const o = track.order.data;
  return (
    <>
      <header className="sign">
        <Logo />
        <div className="sign-title"><h1>{t('trackOrder')}</h1></div>
        {track.token && <Bell base="/track" token={track.token} push={push} />}
        <LangButton />
      </header>
      <Offline />
      <main className="page stack">
        {track.order.error ? <Failed error={track.order.error} retry={track.order.reload} /> : !o ? <Loading /> : (
          <>
            <div className="ticket-number"><small>{t('yourNumber')}</small><strong>{o.number}</strong></div>
            <section className="panel"><Track order={o} /></section>
            {(o.status === 'DELIVERED' || o.status === 'SERVED' || o.status === 'PAID') && (
              <section className="panel"><RatingForm done={o.rated} onSend={(s, c) => action.run(() => track.rate(s, c))} /></section>
            )}
            <section className="panel"><OrderLines order={o} /><BillRows bill={o} /></section>
            {o.status === 'PENDING' && <button className="key" disabled={action.busy} onClick={() => void action.run(() => track.cancel())}>{t('cancelMine')}</button>}
            {track.tracked && <Link className="key yellow" href={`/r/${track.tracked.slug}`}>{t('menu')}</Link>}
          </>
        )}
      </main>
    </>
  );
}
