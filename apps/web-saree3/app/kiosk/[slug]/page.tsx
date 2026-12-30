'use client';
import { use, useCallback, useEffect, useState } from 'react';
import { Live, useAction, useLang, useOnlineOrder } from '@tabliya/api-client';
import type { MenuItem } from '@tabliya/contracts';
import { Board, Customise, LocalLines } from '@/components/menu';
import { BillRows } from '@/components/order';
import { Failed, LangButton, Loading, Logo, Modal, Offline } from '@/components/ui';

/** Idle this long and the screen forgets the last customer. */
const IDLE_MS = 60_000;
const DONE_MS = 15_000;

export default function KioskPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <Live auth={{ slug }} sound={false}><Kiosk slug={slug} /></Live>;
}

function Kiosk({ slug }: { slug: string }) {
  const o = useOnlineOrder(slug, true);
  const { t, name, money, lang } = useLang();
  const action = useAction();
  const [started, setStarted] = useState(false);
  const [item, setItem] = useState<MenuItem | null>(null);
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState<number | null>(null);
  const { form, setForm, cart, quote } = o;

  const clear = cart.clear;
  const reset = useCallback(() => {
    clear();
    setForm({ name: '', phone: '', note: '', couponCode: '' });
    setItem(null);
    setOpen(false);
    setNumber(null);
    setStarted(false);
    // setForm and clear only call state setters, so the first copies stay valid.
  }, []);

  useEffect(() => {
    if (!started) return;
    let timer = setTimeout(reset, number ? DONE_MS : IDLE_MS);
    const bump = () => { clearTimeout(timer); timer = setTimeout(reset, number ? DONE_MS : IDLE_MS); };
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    return () => { clearTimeout(timer); window.removeEventListener('pointerdown', bump); window.removeEventListener('keydown', bump); };
  }, [started, number, reset]);

  if (o.menu.error) return <main className="page"><Failed error={o.menu.error} retry={o.menu.reload} /></main>;
  if (!o.menu.data) return <Loading />;

  if (!started) return (
    <button className="attract" data-testid="kiosk-start" onClick={() => { cart.clear(); setStarted(true); }}>
      <Logo size={160} />
      <h1>{name(o.menu.data.restaurant)}</h1>
      <strong>{t('kiosk')}</strong>
      <span>{t('kioskStart')}</span>
    </button>
  );

  if (number !== null) return (
    <main className="attract done">
      <p>{t('yourNumber')}</p>
      <strong className="giant" data-testid="kiosk-number">{number}</strong>
      <h2>{t('payAtCounter')}</h2>
      <button className="key black big" onClick={reset}>{t('newOrder')}</button>
    </main>
  );

  return (
    <div className="kiosk">
      <header className="sign">
        <Logo />
        <div className="sign-title"><h1>{name(o.menu.data.restaurant)}</h1><p>{t('kiosk')}</p></div>
        <LangButton />
        <button className="key small" onClick={reset}>{t('cancel')}</button>
      </header>
      <Offline />
      <main className="page wide">
        <Board huge menu={o.menu.data} onPick={setItem} onQuick={(l) => cart.add(l)} />
      </main>
      <nav className="deck">
        <button className="key red big grow" data-testid="open-cart" disabled={!cart.count} onClick={() => setOpen(true)}>
          <span className="count">{cart.count}</span>{t('checkout')} · {money(cart.subtotal)}
        </button>
      </nav>
      <Customise item={item} onClose={() => setItem(null)} onAdd={(line) => { cart.add(line); setItem(null); }} />
      <Modal open={open} onClose={() => setOpen(false)} title={t('checkout')}
        footer={cart.count > 0 && (
          <button className="key red big grow" data-testid="place-order" disabled={action.busy || o.missing.length > 0 || !quote.bill}
            onClick={async () => {
              const res = await action.run(() => o.place());
              if (res) { setOpen(false); setNumber(res.order.number); }
            }}>
            {t('placeOrder')}{quote.bill && ` · ${money(quote.bill.total)}`}
          </button>
        )}>
        <LocalLines cart={cart} />
        {cart.count > 0 && (
          <>
            <label className="box">{t('name')}<input data-testid="name" autoComplete="off" value={form.name} onChange={(e) => setForm({ name: e.target.value })} /></label>
            <label className="box">{t('phone')}<input data-testid="phone" autoComplete="off" inputMode="tel" dir="ltr" value={form.phone} onChange={(e) => setForm({ phone: e.target.value })} /></label>
            {quote.error && <p className="flag red">{quote.error.text(lang)}</p>}
            {quote.bill && <BillRows bill={quote.bill} />}
          </>
        )}
      </Modal>
    </div>
  );
}
