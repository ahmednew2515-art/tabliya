'use client';
import Link from 'next/link';
import { useDemo, useLang } from '@tabliya/api-client';
import { Failed, LangButton, Loading, Logo } from '@/components/ui';

export default function Home() {
  const { t, name } = useLang();
  const demo = useDemo();
  return (
    <main className="page stack">
      <div className="spread"><Logo size={64} /><LangButton /></div>
      <h1 className="mega">{t('appName')}</h1>
      <p className="flag yellow">{t('slogan')}</p>
      <Link className="key black big" href="/login">{t('staffLogin')}</Link>
      {demo.error ? <Failed error={demo.error} retry={demo.reload} /> : !demo.data ? <Loading /> : demo.data.enabled && (
        <section className="stack">
          <h2 className="stripe">{t('demoTry')}</h2>
          {demo.data.restaurants.map((r) => (
            <article key={r.slug} className="panel">
              <h3>{name(r)}</h3>
              <Link className="key red big" href={`/r/${r.slug}`}>{t('orderOnline')}</Link>
              <Link className="key yellow" href={`/kiosk/${r.slug}`}>{t('kiosk')}</Link>
              <div className="pair">{r.tables.map((x) => <Link key={x.qrToken} className="key" href={`/t/${x.qrToken}`}>{t('table')} {x.label}</Link>)}</div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
