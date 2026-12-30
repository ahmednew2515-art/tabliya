'use client';
import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAssistant, useItemOptions, useLang, type useLocalCart } from '@tabliya/api-client';
import { ITEM_TAGS, parsePounds, type ItemTag, type LineInput, type Menu, type MenuItem } from '@tabliya/contracts';
import { Empty, Loading, Panel, Shot, Stepper } from './ui';

/** One full-height page per category; swipe sideways between them. */
export function MenuStage({ menu, onPick }: { menu: Menu; onPick: (item: MenuItem) => void }) {
  const { t, name, desc, money } = useLang();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const pages = menu.categories
    .map((c) => ({ c, items: menu.items.filter((i) => i.categoryId === c.id && (!q || `${i.nameAr} ${i.nameEn}`.toLowerCase().includes(q))) }))
    .filter((p) => p.items.length);

  const go = (index: number) => track.current?.children[index]?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  return (
    <div className="stage">
      <nav className="tabs" aria-label={t('menu')}>
        {pages.map(({ c }, i) => (
          <button key={c.id} aria-current={i === active ? 'true' : undefined} onClick={() => go(i)}>
            {name(c)}
            {i === active && <motion.span layoutId="tab-glow" className="glow" />}
          </button>
        ))}
      </nav>
      <input type="search" className="seek" placeholder={t('search')} aria-label={t('search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      {!pages.length && <Empty />}
      <div className="pages" ref={track} onScroll={(e) => {
        const el = e.currentTarget;
        setActive(Math.round(Math.abs(el.scrollLeft) / Math.max(1, el.clientWidth)));
      }}>
        {pages.map(({ c, items }) => (
          <section key={c.id} className="page-col" aria-label={name(c)}>
            {items.map((i) => (
              <button key={i.id} className={`poster${i.available ? '' : ' out'}`} aria-disabled={!i.available} onClick={() => i.available && onPick(i)} data-testid={`menu-item-${i.nameEn}`}>
                <motion.span className="poster-art" layoutId={`art-${i.id}`}><Shot id={i.imageId} alt="" /></motion.span>
                <span className="poster-text">
                  <span className="poster-name">{name(i)}</span>
                  <span className="poster-desc">{desc(i)}</span>
                  <span className="line-row">
                    <span className="money">{money(i.price)}</span>
                    {!i.available && <span className="pill red">{t('soldOut')}</span>}
                    {i.tags.filter((x) => x === 'popular' || x === 'new' || x === 'spicy' || x === 'vegetarian').map((x) => <span key={x} className="pill">{t(`tag_${x}`)}</span>)}
                  </span>
                </span>
              </button>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

/** The dish page: the poster's picture grows into it. */
export function DishPage({ item, onClose, onAdd, busy }: { item: MenuItem | null; onClose: () => void; onAdd: (line: LineInput) => void; busy?: boolean }) {
  return (
    <AnimatePresence>
      {item && <Dish key={item.id} item={item} onClose={onClose} onAdd={onAdd} busy={busy} />}
    </AnimatePresence>
  );
}

function Dish({ item, onClose, onAdd, busy }: { item: MenuItem; onClose: () => void; onAdd: (line: LineInput) => void; busy?: boolean }) {
  const { t, name, desc, money } = useLang();
  const o = useItemOptions(item);
  return (
    <motion.div className="dish-page" role="dialog" aria-modal="true" aria-label={name(item)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="dish-scroll">
        <motion.div className="dish-hero" layoutId={`art-${item.id}`} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}><Shot id={item.imageId} alt={name(item)} /></motion.div>
        <button className="round dish-close" onClick={onClose} aria-label={t('close')} autoFocus>✕</button>
        <div className="dish-body">
          <h2>{name(item)}</h2>
          <p className="soft">{desc(item)}</p>
          {item.modifierGroups.map((g) => (
            <fieldset key={g.id}>
              <legend>
                <h3>{name(g)}</h3>
                <span className={`pill${g.minSelect ? ' amber' : ''}`}>{g.minSelect ? t('required') : g.maxSelect > 1 ? t('upTo', { n: g.maxSelect }) : t('optional')}</span>
              </legend>
              <div className="options">
                {g.modifiers.map((m) => (
                  <button type="button" key={m.id} className="option" aria-pressed={o.selected.includes(m.id)} disabled={!m.available} onClick={() => o.toggle(g.id, m.id)}>
                    <span>{name(m)}</span>{m.price > 0 && <small>+{money(m.price)}</small>}
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          <label className="input">{t('note')}<textarea value={o.note} maxLength={200} placeholder={t('notePlaceholder')} onChange={(e) => o.setNote(e.target.value)} /></label>
        </div>
      </div>
      <footer className="dish-foot">
        <Stepper value={o.qty} onChange={o.setQty} />
        <button className="cta grow" disabled={!o.valid || busy} data-testid="item-add" onClick={() => onAdd(o.line())}>{t('addToCart')} · {money(o.total)}</button>
      </footer>
    </motion.div>
  );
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
    <Panel open={open} onClose={onClose} title={t('stuck')}
      footer={a.reply?.picks.length ? (
        <>
          <button className="ghost" onClick={a.reset}>{t('back')}</button>
          <button className="cta grow" onClick={async () => { await onAdd(a.reply!.picks); a.reset(); onClose(); }}>{t('addAll')} · {money(a.reply.total)}</button>
        </>
      ) : (
        <button className="cta grow" disabled={a.busy || !piasters || piasters < 1000} onClick={() => void a.ask({ people, budget: piasters!, tastes, question: question || undefined })}>
          {a.busy ? t('loading') : t('suggest')}
        </button>
      )}>
      {a.reply ? (
        <>
          <p className={a.reply.askWaiter ? 'notice' : ''}>{a.reply.message[lang]}</p>
          <ul>
            {a.reply.picks.map((p) => {
              const item = menu.items.find((i) => i.id === p.itemId);
              return item ? <li key={p.itemId} className="entry"><Shot id={item.imageId} alt="" className="mini" /><span className="grow">{p.qty}× {name(item)}</span><span className="money">{money(item.price * p.qty)}</span></li> : null;
            })}
          </ul>
        </>
      ) : a.busy ? <Loading /> : (
        <>
          <p className="soft">{t('assistantTitle')}</p>
          <div className="line-row between"><span>{t('people')}</span><Stepper value={people} onChange={(n) => setPeople(Math.min(20, Math.max(1, n)))} /></div>
          <label className="input">{t('budget')}<input inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
          <div><p className="soft">{t('taste')}</p>
            <div className="line-row">{ITEM_TAGS.filter((x) => x !== 'new' && x !== 'combo').map((x) => (
              <button key={x} className="seg" aria-pressed={tastes.includes(x)} onClick={() => setTastes((v) => (v.includes(x) ? v.filter((y) => y !== x) : [...v, x].slice(-6)))}>{t(`tag_${x}`)}</button>
            ))}</div>
          </div>
          <label className="input">{t('question')}<input value={question} maxLength={300} onChange={(e) => setQuestion(e.target.value)} /></label>
          {a.error && <p className="notice">{a.error.text(lang)}</p>}
        </>
      )}
    </Panel>
  );
}

export function LocalLines({ cart }: { cart: ReturnType<typeof useLocalCart> }) {
  const { t, name, money } = useLang();
  if (!cart.lines.length) return <Empty text={t('emptyCart')} />;
  return (
    <ul>
      {cart.lines.map((l) => (
        <li key={l.key} className="entry">
          <Shot id={l.item.imageId} alt="" className="mini" />
          <span className="grow"><b>{name(l.item)}</b><small>{[...l.mods.map(name), l.note].filter(Boolean).join(' · ')}</small><span className="money">{money(l.total)}</span>{!l.available && <span className="pill red">{t('soldOut')}</span>}</span>
          <Stepper value={l.qty} min={0} onChange={(n) => cart.setQty(l.key, n)} />
        </li>
      ))}
    </ul>
  );
}
