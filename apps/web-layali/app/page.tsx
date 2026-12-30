'use client';
import Link from 'next/link';
import { useDemo, useLang } from '@tabliya/api-client';
import { Failed, LangButton, Loading, Logo } from '@/components/ui';

export default function Home() {
  const { t, name } = useLang();
  const demo = useDemo();
  return (
    <main className="column landing">
      <div className="line-row between"><Logo size={44} /><LangButton /></div>
      <h1 className="neon">{t('appName')}</h1>
      <p className="lede">{t('slogan')}</p>
      <Link className="ghost" href="/login">{t('staffLogin')}</Link>
      {demo.error ? <Failed error={demo.error} retry={demo.reload} /> : !demo.data ? <Loading /> : demo.data.enabled && (
        <section className="stack">
          <h2>{t('demoTry')}</h2>
          {demo.data.restaurants.map((r) => (
            <article key={r.slug} className="slab">
              <h3>{name(r)}</h3>
              <Link className="cta" href={`/r/${r.slug}`}>{t('orderOnline')}</Link>
              <div className="duo">{r.tables.map((x) => <Link key={x.qrToken} className="ghost" href={`/t/${x.qrToken}`}>{t('table')} {x.label}</Link>)}</div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
