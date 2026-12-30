'use client';
import { useEffect, useState } from 'react';
import {
  ADMIN_TABS, auditAction, auditDetail, RANGES, SETTINGS_FIELDS, toast, unitName, useAction, useAudit, useLang, useLive,
  useMenuEditor, useQr, useReports, useResource, useRoles, useSettings, useStaff, webUrl,
  type AdminTab, type Field, type ResourceName,
} from '@tabliya/api-client';
import { COURSES, ITEM_TAGS, type FloorTable, type IngredientView, type Named, type Report } from '@tabliya/contracts';
import { StaffScreen } from '@/components/staff';
import { Empty, Failed, Loading, Modal, Pic } from '@/components/ui';

export default function AdminPage() {
  return <StaffScreen permission="reports.view" path="/admin"><Admin /></StaffScreen>;
}

function Admin() {
  const { can } = useStaff();
  const { t } = useLang();
  const [tab, setTab] = useState<AdminTab>('reports');
  return (
    <main className="page wide stack">
      <div className="blocks-nav" role="tablist">
        {ADMIN_TABS.filter((x) => can(x.permission)).map((x) => (
          <button key={x.key} role="tab" data-testid={`tab-${x.key}`} aria-selected={tab === x.key} onClick={() => setTab(x.key)}>{t(`tab_${x.key}`)}</button>
        ))}
      </div>
      <div className="stack">
        {tab === 'reports' ? <Reports /> : tab === 'menu' ? <MenuEditor /> : tab === 'audit' ? <Audit /> : tab === 'settings' ? <SettingsForm /> : (
          <>
            <Resource key={tab} resource={tab} />
            {tab === 'tables' && <QrCodes />}
            {tab === 'users' && <Roles />}
            {tab === 'ingredients' && <Stock />}
          </>
        )}
      </div>
    </main>
  );
}

function Fields({ fields, form, change }: { fields: Field[]; form: Record<string, string | boolean>; change: (n: string, v: string | boolean) => void }) {
  const { t } = useLang();
  return (
    <>
      {fields.map((f) => f.type === 'bool' ? (
        <label key={f.name} className="check-row"><span>{t(f.label)}</span><input type="checkbox" checked={!!form[f.name]} onChange={(e) => change(f.name, e.target.checked)} /></label>
      ) : (
        <label key={f.name} className="box">{t(f.label)}
          {f.type === 'select' ? (
            <select data-testid={`field-${f.name}`} value={String(form[f.name] ?? '')} onChange={(e) => change(f.name, e.target.value)}>
              {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : (
            <input data-testid={`field-${f.name}`} type={f.type === 'password' ? 'password' : f.type === 'email' ? 'email' : 'text'}
              inputMode={f.type === 'money' || f.type === 'percent' ? 'decimal' : f.type === 'number' ? 'numeric' : undefined}
              value={String(form[f.name] ?? '')} onChange={(e) => change(f.name, e.target.value)} />
          )}
        </label>
      ))}
    </>
  );
}

function Resource({ resource }: { resource: ResourceName }) {
  const r = useResource(resource);
  const { t } = useLang();
  const action = useAction();
  const save = () => action.run(async () => {
    const error = await r.save();
    toast(error ?? t('saved'), error ? 'alert' : 'success');
  });
  return (
    <section className="stack">
      <div className="spread"><h2>{t(`tab_${resource}`)}</h2><button className="key red" data-testid="add-new" onClick={r.create}>+ {t('addNew')}</button></div>
      {r.list.error && !r.list.data ? <Failed error={r.list.error} retry={r.list.reload} /> : !r.list.data ? <Loading /> : !r.rows.length ? <Empty /> : (
        <div className="list">
          {r.rows.map((row) => (
            <button key={row.id} className={`entry-card${row.muted ? ' dim' : ''}`} data-testid="admin-row" onClick={() => r.edit(row)}>
              <b>{row.title}</b><small>{row.detail}</small>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!r.editing} onClose={r.cancel} title={t(`tab_${resource}`)}
        footer={<>
          <button className="key red big grow" data-testid="save" disabled={action.busy} onClick={() => void save()}>{t('save')}</button>
          {r.canDelete && r.editing?.id && <button className="key" disabled={action.busy} onClick={() => void action.run(() => r.remove(r.editing!.id!), t('saved'))}>{t('delete')}</button>}
        </>}>
        {r.editing && <Fields fields={r.fields} form={r.editing.form} change={r.change} />}
      </Modal>
    </section>
  );
}

// ---------- reports ----------

/** One series, one hue; the peak is labelled and every value is also in the table. */
function Columns({ data, format }: { data: Array<{ key: string; label: string; value: number }>; format: (n: number) => string }) {
  const { t } = useLang();
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.findIndex((d) => d.value === max);
  const step = Math.ceil(data.length / 8);
  if (!data.some((d) => d.value)) return <Empty />;
  return (
    <>
      <div dir="ltr">
        <div className="bars">
          {data.map((d, i) => (
            <div key={d.key} title={`${d.label}: ${format(d.value)}`}>
              {i === peak && <span>{format(d.value)}</span>}
              <i style={{ height: `${(d.value / max) * 82}%` }} />
            </div>
          ))}
        </div>
        <div className="bars-axis">{data.map((d, i) => <span key={d.key}>{i % step === 0 ? d.label : ''}</span>)}</div>
      </div>
      <details>
        <summary>{t('tableView')}</summary>
        <table className="data"><tbody>{data.filter((d) => d.value).map((d) => <tr key={d.key}><th>{d.label}</th><td>{format(d.value)}</td></tr>)}</tbody></table>
      </details>
    </>
  );
}

function Ranked({ data }: { data: Array<{ label: string; value: number; text: string }> }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <Empty />;
  return (
    <ol className="podium">
      {data.map((d) => (
        <li key={d.label} title={`${d.label}: ${d.text}`}>
          <p className="spread"><span>{d.label}</span><small>{d.text}</small></p>
          <i style={{ width: `${(d.value / max) * 100}%` }} />
        </li>
      ))}
    </ol>
  );
}

function Reports() {
  const { range, setRange, report, ratings, shifts } = useReports();
  const { t, name, money, date, time } = useLang();
  const r: Report | undefined = report.data;
  const whole = (n: number) => money(Math.round(n / 100) * 100);
  return (
    <section className="stack">
      <div className="wrap">{RANGES.map((x) => <button key={x.key} className="toggle" aria-pressed={range === x.key} onClick={() => setRange(x.key)}>{t(x.key)}</button>)}</div>
      {report.error && !r ? <Failed error={report.error} retry={report.reload} /> : !r ? <Loading /> : (
        <>
          <div className="scoreboard">
            <div><span>{t('sales')}</span><strong data-testid="kpi-sales">{money(r.sales)}</strong></div>
            <dl>
              <div><dt>{t('collected')}</dt><dd>{money(r.collected)}</dd></div>
              <div><dt>{t('ordersCount')}</dt><dd data-testid="kpi-orders">{r.ordersCount}</dd></div>
              <div><dt>{t('avgTicket')}</dt><dd>{money(r.averageTicket)}</dd></div>
              <div><dt>{t('prepTime')}</dt><dd>{r.avgPrepMinutes ?? '—'}</dd></div>
              <div><dt>{t('avgRating')}</dt><dd>{r.avgRating ? `${r.avgRating.toFixed(1)} ★ (${r.ratingsCount})` : '—'}</dd></div>
            </dl>
          </div>
          <div className="panel">
            <h3>{t('moneyLeaks')}</h3>
            <dl className="leaks">
              <div><dt>{t('cancellations')} ({r.cancelledCount})</dt><dd>{money(r.cancelledValue)}</dd></div>
              <div><dt>{t('discounts')}</dt><dd>{money(r.discounts)}</dd></div>
              <div><dt>{t('refunds')}</dt><dd>{money(r.refunds)}</dd></div>
              <div><dt>{t('wasteCost')}</dt><dd>{money(r.wasteCost)}</dd></div>
              <div><dt>{t('ingredientCost')}</dt><dd>{money(r.ingredientCost)}</dd></div>
              <div><dt>{t('shiftDiff')}</dt><dd>{money(r.shiftDifference)}</dd></div>
            </dl>
          </div>
          <div className="grid-2">
            <div className="panel"><h3>{t('salesByDay')}</h3>
              <Columns format={whole} data={r.byDay.map((d) => ({ key: d.date, label: `${Number(d.date.slice(8))}/${Number(d.date.slice(5, 7))}`, value: d.sales }))} />
            </div>
            <div className="panel"><h3>{t('byHour')}</h3>
              <Columns format={(n) => String(n)} data={r.byHour.map((h) => ({ key: String(h.hour), label: `${h.hour}:00`, value: h.orders }))} />
            </div>
            <div className="panel"><h3>{t('topItems')}</h3>
              <Ranked data={r.topItems.map((i) => ({ label: name(i as Named), value: i.sales, text: `×${i.qty} · ${money(i.sales)}` }))} />
            </div>
            <div className="panel"><h3>{t('byMethod')}</h3>
              <Ranked data={r.byMethod.map((m) => ({ label: t(`m_${m.method}`), value: m.amount, text: money(m.amount) }))} />
            </div>
            <div className="panel"><h3>{t('shifts')}</h3>
              {!shifts.data?.length ? <Empty /> : <ul>{shifts.data.slice(0, 8).map((s) => (
                <li key={s.id} className="row-line"><span className="grow">{s.userName}<small>{date(s.openedAt)} {time(s.openedAt)}</small></span>
                  <span className="money"><small>{t(s.difference === null ? 'expectedCash' : 'difference')}</small>{money(s.difference ?? s.expectedCash)}</span></li>
              ))}</ul>}
            </div>
            <div className="panel"><h3>{t('ratings')}</h3>
              {!ratings.data?.length ? <Empty /> : <ul>{ratings.data.slice(0, 8).map((x) => (
                <li key={x.id} className="row-line"><span className="grow">{x.comment || t('orderNo', { n: x.orderNumber })}<small>{date(x.at)}</small></span>
                  <span aria-label={`${x.stars}/5`} className="money">{'★'.repeat(x.stars)}</span></li>
              ))}</ul>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

// ---------- menu ----------

function MenuEditor() {
  const m = useMenuEditor();
  const { can } = useStaff();
  const { t, name, money, lang } = useLang();
  const action = useAction();
  const d = m.draft;
  const data = m.menu.data;
  const setGroup = (i: number, p: object) => m.patch({ groups: d!.groups.map((g, x) => (x === i ? { ...g, ...p } : g)) });
  const setOption = (i: number, j: number, p: object) => setGroup(i, { modifiers: d!.groups[i]!.modifiers.map((o, x) => (x === j ? { ...o, ...p } : o)) });
  const setLine = (i: number, p: object) => m.patch({ recipe: d!.recipe.map((r, x) => (x === i ? { ...r, ...p } : r)) });

  return (
    <section className="stack">
      <div className="spread"><h2>{t('tab_menu')}</h2><button className="key red" data-testid="add-new" disabled={!data?.categories.length} onClick={() => void action.run(() => m.open(null))}>+ {t('addNew')}</button></div>
      {m.menu.error && !data ? <Failed error={m.menu.error} retry={m.menu.reload} /> : !data ? <Loading /> : data.categories.map((c) => (
        <div key={c.id} className="stack">
          <h3>{name(c)}</h3>
          <div className="shelf">
            {data.items.filter((i) => i.categoryId === c.id).map((i) => (
              <div key={i.id} className={`card-item${i.active ? '' : ' dim'}`}>
                <Pic id={i.imageId} alt="" />
                <b>{name(i)}</b><small>{money(i.price)}{!i.available && ` · ${t('soldOut')}`}</small>
                <div className="pair">
                  <button className="toggle" data-testid={`edit-${i.nameEn}`} disabled={action.busy} onClick={() => void action.run(() => m.open(i))}>{t('edit')}</button>
                  <button className="toggle" disabled={action.busy} onClick={() => void action.run(() => m.setAvailable(i.id, !i.available))}>{t(i.available ? 'soldOut' : 'available')}</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      <Modal open={!!d} onClose={m.close} title={d ? (lang === 'ar' ? d.nameAr : d.nameEn) || t('addNew') : ''} wide
        footer={d && <>
          <button className="key red big grow" data-testid="save" disabled={action.busy} onClick={() => void action.run(async () => { const e = await m.save(); toast(e ?? t('saved'), e ? 'alert' : 'success'); })}>{t('save')}</button>
          {d.id && <button className="key" disabled={action.busy} onClick={() => void action.run(() => m.hide(d.id!), t('saved'))}>{t('delete')}</button>}
        </>}>
        {d && (
          <>
            <div className="uploader">
              <Pic id={d.imageId} alt="" />
              <label className="box">{t('upload')}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) void action.run(() => m.upload(file), t('saved')); }} />
              </label>
            </div>
            {(['nameAr', 'nameEn', 'descAr', 'descEn'] as const).map((k) => (
              <label key={k} className="box">{t(k)}<input data-testid={`field-${k}`} value={d[k]} onChange={(e) => m.patch({ [k]: e.target.value })} /></label>
            ))}
            <label className="box">{t('price')}<input data-testid="field-price" inputMode="decimal" value={d.price} onChange={(e) => m.patch({ price: e.target.value })} /></label>
            <label className="box">{t('category')}<select value={d.categoryId} onChange={(e) => m.patch({ categoryId: e.target.value })}>{data?.categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}</select></label>
            <label className="box">{t('station')}<select value={d.stationId} onChange={(e) => m.patch({ stationId: e.target.value })}>{m.stations.map((s) => <option key={s.id} value={s.id}>{name(s)}</option>)}</select></label>
            <label className="box">{t('course')}<select value={d.course} onChange={(e) => m.patch({ course: e.target.value })}>{COURSES.map((c) => <option key={c} value={c}>{t(`course_${c}`)}</option>)}</select></label>
            <div className="wrap" role="group" aria-label={t('tags')}>{ITEM_TAGS.map((tag) => <button key={tag} className="toggle" aria-pressed={d.tags.includes(tag)} onClick={() => m.toggleTag(tag)}>{t(`tag_${tag}`)}</button>)}</div>

            <h3>{t('options')}</h3>
            {d.groups.map((g, i) => (
              <fieldset key={i} className="panel">
                <div className="inline">
                  <input aria-label={t('nameAr')} placeholder={t('nameAr')} value={g.nameAr} onChange={(e) => setGroup(i, { nameAr: e.target.value })} />
                  <input aria-label={t('nameEn')} placeholder={t('nameEn')} value={g.nameEn} onChange={(e) => setGroup(i, { nameEn: e.target.value })} />
                  <button className="square" aria-label={t('delete')} onClick={() => m.patch({ groups: d.groups.filter((_, x) => x !== i) })}>×</button>
                </div>
                <div className="pair">
                  <label className="box">{t('minSelect')}<input inputMode="numeric" value={g.minSelect} onChange={(e) => setGroup(i, { minSelect: Number(e.target.value.replace(/\D/g, '')) })} /></label>
                  <label className="box">{t('maxSelect')}<input inputMode="numeric" value={g.maxSelect} onChange={(e) => setGroup(i, { maxSelect: Number(e.target.value.replace(/\D/g, '')) })} /></label>
                </div>
                {g.modifiers.map((o, j) => (
                  <div key={j} className="inline">
                    <input aria-label={t('nameAr')} placeholder={t('nameAr')} value={o.nameAr} onChange={(e) => setOption(i, j, { nameAr: e.target.value })} />
                    <input aria-label={t('nameEn')} placeholder={t('nameEn')} value={o.nameEn} onChange={(e) => setOption(i, j, { nameEn: e.target.value })} />
                    <input aria-label={t('price')} inputMode="decimal" className="narrow" value={o.price} onChange={(e) => setOption(i, j, { price: e.target.value })} />
                    <button className="square" aria-label={t('delete')} onClick={() => setGroup(i, { modifiers: g.modifiers.filter((_, x) => x !== j) })}>×</button>
                  </div>
                ))}
                <button className="key" onClick={() => setGroup(i, { modifiers: [...g.modifiers, { nameAr: '', nameEn: '', price: '0' }] })}>+ {t('addOption')}</button>
              </fieldset>
            ))}
            <button className="key" onClick={m.addGroup}>+ {t('addGroup')}</button>

            {can('inventory.manage') && (
              <>
                <h3>{t('recipe')}</h3>
                {d.recipe.map((r, i) => (
                  <div key={i} className="inline">
                    <select aria-label={t('ingredient')} value={r.ingredientId} onChange={(e) => setLine(i, { ingredientId: e.target.value })}>
                      <option value="">{t('ingredient')}</option>
                      {m.ingredients.map((x) => <option key={x.id} value={x.id}>{x.name} ({unitName(x.unit, lang)})</option>)}
                    </select>
                    <input aria-label={t('qty')} placeholder={t('qty')} inputMode="numeric" className="narrow" value={r.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/\D/g, '') })} />
                    <button className="square" aria-label={t('delete')} onClick={() => m.patch({ recipe: d.recipe.filter((_, x) => x !== i) })}>×</button>
                  </div>
                ))}
                <button className="key" onClick={() => m.patch({ recipe: [...d.recipe, { ingredientId: '', qty: '' }] })}>+ {t('ingredient')}</button>
              </>
            )}
          </>
        )}
      </Modal>
    </section>
  );
}

// ---------- tables, roles, stock ----------

function QrCodes() {
  const { api, token } = useStaff();
  const { t } = useLang();
  const action = useAction();
  const tables = useLive(token ? 'res:tables' : null, () => api<FloorTable[]>('/admin/tables'), []);
  const [base, setBase] = useState('');
  useEffect(() => setBase(webUrl()), []);
  return (
    <section className="stack">
      <h2>{t('qrTitle')}</h2>
      <label className="box">{t('qrBase')}<input dir="ltr" data-testid="qr-base" value={base} onChange={(e) => setBase(e.target.value)} /></label>
      <button className="key red" onClick={() => {
        document.body.classList.add('print-qr');
        window.addEventListener('afterprint', () => document.body.classList.remove('print-qr'), { once: true });
        window.print();
      }}>{t('printQr')}</button>
      {!tables.data ? <Loading /> : (
        <div className="qr-sheet">
          {tables.data.filter((x) => x.active).map((x) => (
            <QrCard key={x.id} table={x} url={`${base.replace(/\/$/, '')}/t/${x.qrToken}`} busy={action.busy}
              rotate={() => void action.run(async () => { await api(`/admin/tables/${x.id}/rotate`, {}); await tables.reload(); }, t('saved'))} />
          ))}
        </div>
      )}
    </section>
  );
}

function QrCard({ table, url, rotate, busy }: { table: FloorTable; url: string; rotate: () => void; busy: boolean }) {
  const { t } = useLang();
  const src = useQr(url);
  return (
    <div className="qr-card" data-testid={`qr-${table.label}`} data-url={url}>
      <h3>{t('table')} {table.label}</h3>
      {src && <img src={src} alt={url} />}
      <p>{t('scanToOrder')}</p>
      <button className="toggle" disabled={busy} onClick={rotate}>{t('rotate')}</button>
    </div>
  );
}

function Roles() {
  const r = useRoles();
  const { lang, t } = useLang();
  const action = useAction();
  if (!r.editable) return null;
  return (
    <section className="stack">
      <h2>{t('rolesTitle')}</h2>
      {r.roles.data?.map((role) => (
        <details key={role.id} className="panel">
          <summary><b>{lang === 'ar' ? role.nameAr : role.nameEn}</b> · {role.permissions.length}</summary>
          <div className="wrap">
            {r.permissions.map((p) => <button key={p} className="toggle" dir="ltr" aria-pressed={role.permissions.includes(p)} disabled={action.busy} onClick={() => void action.run(() => r.toggle(role, p), t('saved'))}>{p}</button>)}
          </div>
        </details>
      ))}
    </section>
  );
}

function Stock() {
  const { api, token } = useStaff();
  const { t, lang, date, time } = useLang();
  const action = useAction();
  const ingredients = useLive(token ? 'res:ingredients' : null, () => api<IngredientView[]>('/admin/ingredients'), ['stock', 'orders']);
  const moves = useLive(token ? 'movements' : null, () => api<Array<{ id: string; name: string; unit: IngredientView['unit']; delta: number; note: string | null; at: string }>>('/admin/movements'), ['stock', 'orders']);
  const [form, setForm] = useState({ id: '', type: 'PURCHASE' as 'PURCHASE' | 'WASTE' | 'ADJUST', qty: '', note: '' });
  const qty = Number(form.qty);
  const valid = !!form.id && Number.isInteger(qty) && qty !== 0 && (form.type === 'ADJUST' || qty > 0);
  return (
    <section className="stack">
      <h2>{t('movements')}</h2>
      <div className="panel">
        <select aria-label={t('ingredient')} data-testid="stock-ingredient" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })}>
          <option value="">{t('ingredient')}</option>
          {ingredients.data?.map((i) => <option key={i.id} value={i.id}>{i.name} ({unitName(i.unit, lang)})</option>)}
        </select>
        <div className="pair">{(['PURCHASE', 'WASTE', 'ADJUST'] as const).map((k) => <button key={k} className="toggle" aria-pressed={form.type === k} onClick={() => setForm({ ...form, type: k })}>{t(k === 'PURCHASE' ? 'purchase' : k === 'WASTE' ? 'waste' : 'adjust')}</button>)}</div>
        <div className="pair">
          <input aria-label={t('qty')} placeholder={t('qty')} data-testid="stock-qty" dir="ltr" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
          <input aria-label={t('note')} placeholder={t('reason')} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <button className="key red" data-testid="stock-save" disabled={!valid || action.busy} onClick={() => void action.run(async () => {
          await api(`/admin/ingredients/${form.id}/stock`, { type: form.type, qty, note: form.note || undefined });
          setForm({ ...form, qty: '', note: '' });
          await Promise.all([ingredients.reload(), moves.reload()]);
        }, t('saved'))}>{t('save')}</button>
      </div>
      <ul>{moves.data?.slice(0, 20).map((x) => (
        <li key={x.id} className="row-line"><span className="grow">{x.name}<small>{date(x.at)} {time(x.at)}{x.note ? ` · ${x.note}` : ''}</small></span><span dir="ltr">{x.delta > 0 ? '+' : ''}{x.delta} {unitName(x.unit, lang)}</span></li>
      ))}</ul>
    </section>
  );
}

// ---------- audit, settings ----------

function Audit() {
  const audit = useAudit();
  const { money, date, time, lang } = useLang();
  if (audit.error && !audit.data) return <Failed error={audit.error} retry={audit.reload} />;
  if (!audit.data) return <Loading />;
  if (!audit.data.length) return <Empty />;
  return (
    <ul className="log">
      {audit.data.map((e) => (
        <li key={e.id} data-testid="audit-row">
          <time>{date(e.at)} {time(e.at)}</time>
          <b>{auditAction(e.action, lang)} · {e.userName}</b>
          <small>{auditDetail(e, money)}</small>
        </li>
      ))}
    </ul>
  );
}

function SettingsForm() {
  const s = useSettings();
  const { t } = useLang();
  const action = useAction();
  if (s.settings.error && !s.settings.data) return <Failed error={s.settings.error} retry={s.settings.reload} />;
  if (!s.form) return <Loading />;
  const slug = s.settings.data!.slug;
  return (
    <section className="panel">
      <Fields fields={SETTINGS_FIELDS} form={s.form} change={s.change} />
      <p className="quiet">{t('orderOnline')}: <a href={`/r/${slug}`} dir="ltr">/r/{slug}</a></p>
      <button className="key red" data-testid="save" disabled={action.busy} onClick={() => void action.run(() => s.save(), t('saved'))}>{t('save')}</button>
    </section>
  );
}
