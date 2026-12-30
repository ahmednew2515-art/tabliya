'use client';
import { useCallback, useState } from 'react';
import { motion } from 'motion/react';
import { useAssistant, useItemOptions, useLang, type useLocalCart } from '@tabliya/api-client';
import { ITEM_TAGS, parsePounds, type ItemTag, type LineInput, type Menu, type MenuItem } from '@tabliya/contracts';
import { Dish, Empty, Loading, Sheet, Stepper } from './ui';

/** The calm menu: category chips and large photos. */
export function MenuList({ menu, onPick }: { menu: Menu; onPick: (item: MenuItem) => void }) {
  const { t, name, desc, money } = useLang();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const match = (i: MenuItem) => !q || `${i.nameAr} ${i.nameEn}`.toLowerCase().includes(q);
  const sections = menu.categories.map((c) => ({ c, items: menu.items.filter((i) => i.categoryId === c.id && match(i)) })).filter((s) => s.items.length);
  return (
    <>
      <nav className="cats scroller" aria-label={t('menu')}>
        {sections.map(({ c }) => (
          <button key={c.id} className="chip" onClick={() => document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{name(c)}</button>
        ))}
      </nav>
      <input type="search" placeholder={t('search')} aria-label={t('search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      {!sections.length && <Empty />}
      {sections.map(({ c, items }) => (
        <section key={c.id} id={`cat-${c.id}`} className="section" style={{ scrollMarginTop: 130 }}>
          <h2>{name(c)}</h2>
          <div className="menu-grid">
            {items.map((i) => (
              <button key={i.id} className={`dish-card${i.available ? '' : ' out'}`} onClick={() => i.available && onPick(i)} aria-disabled={!i.available} data-testid={`menu-item-${i.nameEn}`}>
                <Dish id={i.imageId} alt="" />
                <span className="body">
                  <span className="row between nowrap"><h3 className="grow">{name(i)}</h3><span className="price">{money(i.price)}</span></span>
                  <span className="muted">{desc(i)}</span>
                  <span className="row">
                    {!i.available && <span className="tag red">{t('soldOut')}</span>}
                    {i.tags.filter((x) => x === 'popular' || x === 'new' || x === 'spicy' || x === 'vegetarian').map((x) => <span key={x} className="tag">{t(`tag_${x}`)}</span>)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

export function ItemSheet({ item, onClose, onAdd, busy }: {
  item: MenuItem | null; onClose: () => void; onAdd: (line: LineInput, image: HTMLElement | null) => void; busy?: boolean;
}) {
  const { t, name, desc, money } = useLang();
  const o = useItemOptions(item);
  return (
    <Sheet
      open={!!item} onClose={onClose} title={item ? name(item) : ''}
      footer={item && (
        <>
          <Stepper value={o.qty} onChange={o.setQty} />
          <button className="btn primary big grow" disabled={!o.valid || busy} data-testid="item-add"
            onClick={() => onAdd(o.line(), document.querySelector<HTMLElement>('.sheet .dish'))}>
            {t('addToCart')} · {money(o.total)}
          </button>
        </>
      )}
    >
      {item && (
        <>
          <Dish id={item.imageId} alt={name(item)} className="item-photo" />
          <p className="muted">{desc(item)}</p>
          {item.modifierGroups.map((g) => (
            <fieldset key={g.id} className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="row" style={{ marginBottom: 8 }}>
                <h3>{name(g)}</h3>
                <span className={`tag${g.minSelect ? ' gold' : ''}`}>{g.minSelect ? t('required') : g.maxSelect > 1 ? t('upTo', { n: g.maxSelect }) : t('optional')}</span>
              </legend>
              {g.modifiers.map((m) => (
                <button type="button" key={m.id} className="choice" aria-pressed={o.selected.includes(m.id)} disabled={!m.available} onClick={() => o.toggle(g.id, m.id)}>
                  <span>{name(m)}</span>{m.price > 0 && <span className="muted">+{money(m.price)}</span>}
                </button>
              ))}
            </fieldset>
          ))}
          <label className="field">{t('note')}<textarea value={o.note} maxLength={200} placeholder={t('notePlaceholder')} onChange={(e) => o.setNote(e.target.value)} /></label>
        </>
      )}
    </Sheet>
  );
}

/** A dot of the dish flies into the cart button. */
export function useFly() {
  const [flights, setFlights] = useState<Array<{ id: number; src: string; from: DOMRect; to: DOMRect }>>([]);
  const fly = useCallback((image: HTMLElement | null) => {
    const target = document.querySelector('[data-testid=open-cart]');
    if (!(image instanceof HTMLImageElement) || !target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setFlights((f) => [...f, { id: Date.now(), src: image.src, from: image.getBoundingClientRect(), to: target.getBoundingClientRect() }]);
  }, []);
  const layer = flights.map((f) => (
    <motion.img
      key={f.id} src={f.src} alt="" className="fly"
      initial={{ left: f.from.left + f.from.width / 2 - 45, top: f.from.top + f.from.height / 2 - 45, width: 90, height: 90, opacity: 1 }}
      animate={{ left: f.to.left + f.to.width / 2 - 14, top: f.to.top + 4, width: 28, height: 28, opacity: 0.4 }}
      transition={{ duration: 0.3, ease: [0.5, 0, 0.7, 0.4] }}
      onAnimationComplete={() => setFlights((all) => all.filter((x) => x.id !== f.id))}
    />
  ));
  return { fly, layer };
}

export function Assistant({ slug, menu, open, onClose, onAdd }: {
  slug: string; menu: Menu; open: boolean; onClose: () => void; onAdd: (lines: LineInput[]) => Promise<unknown> | void;
}) {
  const { t, lang, name, money } = useLang();
  const a = useAssistant(slug);
  const [people, setPeople] = useState(2);
  const [budget, setBudget] = useState('400');
  const [tastes, setTastes] = useState<ItemTag[]>([]);
  const [question, setQuestion] = useState('');
  const piasters = parsePounds(budget);
  return (
    <Sheet
      open={open} onClose={onClose} title={t('stuck')}
      footer={a.reply?.picks.length ? (
        <>
          <button className="btn" onClick={a.reset}>{t('back')}</button>
          <button className="btn primary grow" onClick={async () => { await onAdd(a.reply!.picks); a.reset(); onClose(); }}>{t('addAll')} · {money(a.reply.total)}</button>
        </>
      ) : (
        <button className="btn primary big grow" disabled={a.busy || !piasters || piasters < 1000}
          onClick={() => void a.ask({ people, budget: piasters!, tastes, question: question || undefined })}>
          {a.busy ? t('loading') : t('suggest')}
        </button>
      )}
    >
      {a.reply ? (
        <>
          <p className={a.reply.askWaiter ? 'hint' : ''}>{a.reply.message[lang]}</p>
          <ul>
            {a.reply.picks.map((p) => {
              const item = menu.items.find((i) => i.id === p.itemId);
              return item && <li key={p.itemId} className="line"><Dish id={item.imageId} alt="" className="thumb" /><span className="grow">{name(item)}</span><b>×{p.qty}</b></li>;
            })}
          </ul>
        </>
      ) : (
        <>
          <p className="muted">{t('assistantTitle')}</p>
          <div className="row between"><span>{t('people')}</span><Stepper value={people} onChange={(n) => setPeople(Math.min(20, Math.max(1, n)))} /></div>
          <label className="field">{t('budget')}<input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
          <div className="row" role="group" aria-label={t('taste')}>
            {ITEM_TAGS.filter((x) => !['popular', 'new', 'combo', 'hot'].includes(x)).map((x) => (
              <button key={x} className="chip" aria-pressed={tastes.includes(x)} onClick={() => setTastes((v) => (v.includes(x) ? v.filter((y) => y !== x) : [...v.slice(-5), x]))}>{t(`tag_${x}`)}</button>
            ))}
          </div>
          <label className="field">{t('question')}<input value={question} maxLength={300} onChange={(e) => setQuestion(e.target.value)} /></label>
          {a.error && <p className="hint">{a.error.text(lang)}</p>}
          {a.busy && <Loading />}
        </>
      )}
    </Sheet>
  );
}

export function LocalLines({ cart }: { cart: ReturnType<typeof useLocalCart> }) {
  const { t, name, money } = useLang();
  if (!cart.lines.length) return <Empty text={t('emptyCart')} />;
  return (
    <ul>
      {cart.lines.map((l) => (
        <li key={l.key} className="line">
          <Dish id={l.item.imageId} alt="" className="thumb" />
          <span className="grow">
            <b>{name(l.item)}</b>
            <span className="muted" style={{ display: 'block' }}>{[...l.mods.map(name), l.note].filter(Boolean).join('، ')}</span>
            <span className="price">{money(l.total)}</span>
            {!l.available && <span className="tag red">{t('soldOut')}</span>}
          </span>
          <Stepper value={l.qty} min={0} onChange={(n) => cart.setQty(l.key, n)} />
        </li>
      ))}
    </ul>
  );
}
