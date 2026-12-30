'use client';
import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Live, trackedOrders, useAction, useLang, useOnlineOrder, type Tracked } from '@tabliya/api-client';
import type { MenuItem } from '@tabliya/contracts';
import { Assistant, DishPage, LocalLines, MenuStage } from '@/components/menu';
import { BillRows } from '@/components/order';
import { Failed, LangButton, Loading, Logo, Offline, Panel } from '@/components/ui';

export default function RestaurantPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <Live auth={{ slug }} sound={false}><Ordering slug={slug} /></Live>;
}

function Ordering({ slug }: { slug: string }) {
  const o = useOnlineOrder(slug);
  const { t, name, money, lang } = useLang();
  const router = useRouter();
  const action = useAction();
  const [item, setItem] = useState<MenuItem | null>(null);
  const [view, setView] = useState<'cart' | 'assistant' | null>(null);
  const [recent, setRecent] = useState<Tracked[]>([]);
  useEffect(() => setRecent(trackedOrders().filter((x) => x.slug === slug).slice(0, 2)), [slug]);
  const { form, setForm, cart, quote } = o;
  const bad = (f: string) => o.missing.includes(f as never);

  if (o.menu.error) return <main className="column"><Failed error={o.menu.error} retry={o.menu.reload} /></main>;
  if (!o.menu.data) return <Loading />;
  return (
    <div className="screen">
      <header className="bar">
        <Logo />
        <div className="bar-title"><h1>{name(o.menu.data.restaurant)}</h1><p>{t('delivery')} · {t('takeaway')}</p></div>
        {recent.map((r) => <Link key={r.id} className="ghost" href={`/o/${r.id}`}>#{r.number}</Link>)}
        <LangButton />
      </header>
      <Offline />
      <MenuStage menu={o.menu.data} onPick={setItem} />
      <nav className="pillbar">
        <button onClick={() => setView('assistant')}>{t('stuck')}</button>
        <button className="main" data-testid="open-cart" onClick={() => setView('cart')}>
          {t('checkout')}<span className="pip inline">{cart.count}</span><span className="money">{money(cart.subtotal)}</span>
        </button>
      </nav>
      <DishPage item={item} onClose={() => setItem(null)} onAdd={(line) => { cart.add(line); setItem(null); }} />
      <Assistant slug={slug} menu={o.menu.data} open={view === 'assistant'} onClose={() => setView(null)} onAdd={(lines) => lines.forEach((l) => cart.add(l))} />

      <Panel open={view === 'cart'} onClose={() => setView(null)} title={t('checkout')}
        footer={cart.count > 0 && (
          <button className="cta grow" data-testid="place-order" disabled={action.busy || o.missing.length > 0 || o.shortOfMin > 0 || !quote.bill}
            onClick={async () => {
              const res = await action.run(() => o.place(), t('orderSent'));
              if (res) router.push(`/o/${res.order.id}`);
            }}>
            {t('placeOrder')}{quote.bill && ` · ${money(quote.bill.total)}`}
          </button>
        )}>
        <LocalLines cart={cart} />
        {cart.count > 0 && (
          <>
            <div className="duo" role="group">
              {(['DELIVERY', 'TAKEAWAY'] as const).map((type) => (
                <button key={type} className="seg" aria-pressed={form.type === type} onClick={() => setForm({ type })}>{t(type === 'DELIVERY' ? 'delivery' : 'takeaway')}</button>
              ))}
            </div>
            <label className="input">{t('name')}<input data-testid="name" autoComplete="name" value={form.name} onChange={(e) => setForm({ name: e.target.value })} aria-invalid={bad('name')} /></label>
            <label className="input">{t('phone')}<input data-testid="phone" inputMode="tel" autoComplete="tel" dir="ltr" value={form.phone} onChange={(e) => setForm({ phone: e.target.value })} aria-invalid={bad('phone')} /></label>
            {form.type === 'DELIVERY' && (
              <>
                <label className="input">{t('zone')}
                  <select data-testid="zone-select" value={form.zoneId} onChange={(e) => setForm({ zoneId: e.target.value })}>
                    <option value="">{t('chooseZone')}</option>
                    {o.zones.data?.map((z) => <option key={z.id} value={z.id}>{name(z)} · {money(z.fee)}</option>)}
                  </select>
                </label>
                <label className="input">{t('address')}<textarea data-testid="address" autoComplete="street-address" value={form.address} onChange={(e) => setForm({ address: e.target.value })} /></label>
              </>
            )}
            <label className="input">{t('note')}<input value={form.note} onChange={(e) => setForm({ note: e.target.value })} /></label>
            <label className="input">{t('couponCode')}<input dir="ltr" value={form.couponCode} onChange={(e) => setForm({ couponCode: e.target.value.toUpperCase() })} /></label>
            {o.shortOfMin > 0 && <p className="notice" data-testid="below-min">{t('belowMin', { n: money(o.shortOfMin) })}</p>}
            {quote.error && <p className="notice">{quote.error.text(lang)}</p>}
            {quote.bill && <BillRows bill={quote.bill} />}
          </>
        )}
      </Panel>
    </div>
  );
}
