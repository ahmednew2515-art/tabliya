'use client';
import Link from 'next/link';
import { useDemo, useLang } from '@tabliya/api-client';
import { Failed, LangButton, Loading, Logo } from '@/components/ui';

export default function Home() {
  const { t, name } = useLang();
  const demo = useDemo();
  return (
    <main className="page">
      <div className="row between"><span /><LangButton /></div>
      <div className="hero">
        <Logo size={96} />
        <h1>{t('appName')}</h1>
        <p>{t('slogan')}</p>
        <Link className="btn solid big" href="/login">{t('staffLogin')}</Link>
      </div>
      {demo.error ? <Failed error={demo.error} retry={demo.reload} /> : !demo.data ? <Loading /> : demo.data.enabled && (
        <section className="stack">
          <h2>{t('demoTry')}</h2>
          {demo.data.restaurants.map((r) => (
            <article key={r.slug} className="card stack">
              <h3>{name(r)}</h3>
              <Link className="btn primary" href={`/r/${r.slug}`}>{t('orderOnline')}</Link>
              <div className="row">{r.tables.map((x) => <Link key={x.qrToken} className="btn" href={`/t/${x.qrToken}`}>{t('table')} {x.label}</Link>)}</div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
