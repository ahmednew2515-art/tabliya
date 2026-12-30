'use client';
import { useState } from 'react';
import { motion } from 'motion/react';
import { useAssistant, useItemOptions, useLang, type useLocalCart } from '@tabliya/api-client';
import { ITEM_TAGS, parsePounds, type ItemTag, type LineInput, type Menu, type MenuItem } from '@tabliya/contracts';
import { Empty, Loading, Modal, Pic, Stepper } from './ui';

/** The line added by one tap: the first choice of every required group. */
export const quickLine = (item: MenuItem): LineInput => ({
  itemId: item.id, qty: 1,
  modifierIds: item.modifierGroups.flatMap((g) => g.modifiers.filter((m) => m.available).slice(0, g.minSelect).map((m) => m.id)),
});

/** A wall of big tiles with a combo strip on top. Tap a tile to customise, tap + to add at once. */
export function Board({ menu, onPick, onQuick, busy, huge }: {
  menu: Menu; onPick: (item: MenuItem) => void; onQuick: (line: LineInput) => void; busy?: boolean; huge?: boolean;
}) {
  const { t, name, desc, money } = useLang();
  const [cat, setCat] = useState('');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const combos = menu.items.filter((i) => i.tags.includes('combo') && i.available);
  const sections = menu.categories
    .filter((c) => !cat || c.id === cat)
    .map((c) => ({ c, items: menu.items.filter((i) => i.categoryId === c.id && (!q || `${i.nameAr} ${i.nameEn}`.toLowerCase().includes(q))) }))
    .filter((s) => s.items.length);

  return (
    <div className={`board-menu${huge ? ' huge' : ''}`}>
      {combos.length > 0 && !cat && !q && (
        <section className="combos" aria-label={t('tag_combo')}>
          {combos.map((i) => (
            <button key={i.id} className="combo" data-testid={`combo-${i.nameEn}`} disabled={busy} onClick={() => onQuick(quickLine(i))}>
              <Pic id={i.imageId} alt="" />
              <span><b>{name(i)}</b><small>{desc(i)}</small><em>{money(i.price)}</em></span>
              <i aria-hidden="true">+</i>
            </button>
          ))}
        </section>
      )}
      <nav className="cats" aria-label={t('menu')}>
        <button aria-pressed={!cat} onClick={() => setCat('')}>{t('menu')}</button>
        {menu.categories.map((c) => <button key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{name(c)}</button>)}
      </nav>
      {!huge && <input type="search" placeholder={t('search')} aria-label={t('search')} value={query} onChange={(e) => setQuery(e.target.value)} />}
      {!sections.length && <Empty />}
      {sections.map(({ c, items }) => (
        <section key={c.id}>
          <h2 className="stripe">{name(c)}</h2>
          <div className="tiles">
            {items.map((i) => (
              <div key={i.id} className={`item${i.available ? '' : ' out'}`}>
                <button className="item-open" data-testid={`menu-item-${i.nameEn}`} aria-disabled={!i.available} onClick={() => i.available && onPick(i)}>
                  <Pic id={i.imageId} alt="" />
                  <b>{name(i)}</b>
                  <em>{money(i.price)}</em>
                  {!i.available && <span className="stamp">{t('soldOut')}</span>}
                </button>
                {i.available && <motion.button whileTap={{ scale: 0.8 }} className="quick" data-testid={`quick-${i.nameEn}`} disabled={busy} aria-label={`${t('add')} ${name(i)}`} onClick={() => onQuick(quickLine(i))}>+</motion.button>}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export function Customise({ item, onClose, onAdd, busy }: { item: MenuItem | null; onClose: () => void; onAdd: (line: LineInput) => void; busy?: boolean }) {
  const { t, name, desc, money } = useLang();
  const o = useItemOptions(item);
  return (
    <Modal open={!!item} onClose={onClose} title={item ? name(item) : ''}
      footer={item && <>
        <Stepper value={o.qty} onChange={o.setQty} />
        <button className="key red big grow" disabled={!o.valid || busy} data-testid="item-add" onClick={() => onAdd(o.line())}>{t('addToCart')} · {money(o.total)}</button>
      </>}>
      {item && (
        <>
          <Pic id={item.imageId} alt={name(item)} className="hero-pic" />
          <p>{desc(item)}</p>
          {item.modifierGroups.map((g) => (
            <fieldset key={g.id}>
              <legend><h3>{name(g)}</h3><span className="sticker">{g.minSelect ? t('required') : g.maxSelect > 1 ? t('upTo', { n: g.maxSelect }) : t('optional')}</span></legend>
              <div className="picks">
                {g.modifiers.map((m) => (
                  <button type="button" key={m.id} className="pick" aria-pressed={o.selected.includes(m.id)} disabled={!m.available} onClick={() => o.toggle(g.id, m.id)}>
                    <b>{name(m)}</b>{m.price > 0 && <small>+{money(m.price)}</small>}
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          <label className="box">{t('note')}<textarea value={o.note} maxLength={200} placeholder={t('notePlaceholder')} onChange={(e) => o.setNote(e.target.value)} /></label>
        </>
      )}
    </Modal>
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
    <Modal open={open} onClose={onClose} title={t('stuck')}
      footer={a.reply?.picks.length ? (
        <>
          <button className="key" onClick={a.reset}>{t('back')}</button>
          <button className="key red grow" onClick={async () => { await onAdd(a.reply!.picks); a.reset(); onClose(); }}>{t('addAll')} · {money(a.reply.total)}</button>
        </>
      ) : (
        <button className="key red big grow" disabled={a.busy || !piasters || piasters < 1000} onClick={() => void a.ask({ people, budget: piasters!, tastes, question: question || undefined })}>
          {a.busy ? t('loading') : t('suggest')}
        </button>
      )}>
      {a.reply ? (
        <>
          <p className={a.reply.askWaiter ? 'flag' : ''}>{a.reply.message[lang]}</p>
          <ul>
            {a.reply.picks.map((p) => {
              const item = menu.items.find((i) => i.id === p.itemId);
              return item ? <li key={p.itemId} className="row-line"><Pic id={item.imageId} alt="" className="mini" /><span className="grow">{p.qty}× {name(item)}</span><b>{money(item.price * p.qty)}</b></li> : null;
            })}
          </ul>
        </>
      ) : a.busy ? <Loading /> : (
        <>
          <p>{t('assistantTitle')}</p>
          <div className="spread"><b>{t('people')}</b><Stepper value={people} onChange={(n) => setPeople(Math.min(20, Math.max(1, n)))} /></div>
          <label className="box">{t('budget')}<input inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
          <p><b>{t('taste')}</b></p>
          <div className="wrap">{ITEM_TAGS.filter((x) => x !== 'new' && x !== 'combo').map((x) => (
            <button key={x} className="toggle" aria-pressed={tastes.includes(x)} onClick={() => setTastes((v) => (v.includes(x) ? v.filter((y) => y !== x) : [...v, x].slice(-6)))}>{t(`tag_${x}`)}</button>
          ))}</div>
          <label className="box">{t('question')}<input value={question} maxLength={300} onChange={(e) => setQuestion(e.target.value)} /></label>
          {a.error && <p className="flag">{a.error.text(lang)}</p>}
        </>
      )}
    </Modal>
  );
}

export function LocalLines({ cart }: { cart: ReturnType<typeof useLocalCart> }) {
  const { t, name, money } = useLang();
  if (!cart.lines.length) return <Empty text={t('emptyCart')} />;
  return (
    <ul>
      {cart.lines.map((l) => (
        <li key={l.key} className="row-line">
          <Pic id={l.item.imageId} alt="" className="mini" />
          <span className="grow"><b>{name(l.item)}</b><small>{[...l.mods.map(name), l.note].filter(Boolean).join(' · ')}</small><em>{money(l.total)}</em>{!l.available && <span className="sticker red">{t('soldOut')}</span>}</span>
          <Stepper value={l.qty} min={0} onChange={(n) => cart.setQty(l.key, n)} />
        </li>
      ))}
    </ul>
  );
}
