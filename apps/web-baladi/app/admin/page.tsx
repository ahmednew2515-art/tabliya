'use client';
import { useEffect, useState } from 'react';
import {
  ADMIN_TABS, auditAction, auditDetail, RANGES, SETTINGS_FIELDS, toast, unitName, useAction, useAudit, useLang,
  useMenuEditor, useQr, useReports, useResource, useRoles, useSettings, useStaff, useLive, webUrl,
  type AdminTab, type Field, type ResourceName,
} from '@tabliya/api-client';
import { COURSES, ITEM_TAGS, type FloorTable, type IngredientView, type Named, type Report } from '@tabliya/contracts';
import { StaffScreen } from '@/components/staff';
import { Dish, Empty, Failed, Loading, Sheet } from '@/components/ui';

export default function AdminPage() {
  return <StaffScreen permission="reports.view" path="/admin"><Admin /></StaffScreen>;
}

function Admin() {
  const { can } = useStaff();
  const { t } = useLang();
  const tabs = ADMIN_TABS.filter((x) => can(x.permission));
  const [tab, setTab] = useState<AdminTab>('reports');
  return (
    <main className="page wide stack">
      <div className="scroller" role="tablist">
        {tabs.map((x) => <button key={x.key} role="tab" className="chip" data-testid={`tab-${x.key}`} aria-selected={tab === x.key} aria-pressed={tab === x.key} onClick={() => setTab(x.key)}>{t(`tab_${x.key}`)}</button>)}
      </div>
      {tab === 'reports' ? <Reports /> : tab === 'menu' ? <MenuEditor /> : tab === 'audit' ? <Audit /> : tab === 'settings' ? <SettingsForm /> : (
        <>
          <Resource key={tab} resource={tab} />
          {tab === 'tables' && <QrCodes />}
          {tab === 'users' && <Roles />}
          {tab === 'ingredients' && <Stock />}
        </>
      )}
    </main>
  );
}

function Fields({ fields, form, change }: { fields: Field[]; form: Record<string, string | boolean>; change: (n: string, v: string | boolean) => void }) {
  const { t } = useLang();
  return (
    <>
      {fields.map((f) => f.type === 'bool' ? (
        <label key={f.name} className="row nowrap">
          <input type="checkbox" checked={!!form[f.name]} onChange={(e) => change(f.name, e.target.checked)} />{t(f.label)}
        </label>
      ) : (
        <label key={f.name} className="field">{t(f.label)}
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
      <div className="row between">
        <h2>{t(`tab_${resource}`)}</h2>
        <button className="btn solid" data-testid="add-new" onClick={r.create}>+ {t('addNew')}</button>
      </div>
      {r.list.error && !r.list.data ? <Failed error={r.list.error} retry={r.list.reload} /> : !r.list.data ? <Loading /> : !r.rows.length ? <Empty /> : (
        r.rows.map((row) => (
          <button key={row.id} className={`admin-row${row.muted ? ' muted-row' : ''}`} data-testid="admin-row" onClick={() => r.edit(row)}>
            <span className="grow"><b>{row.title}</b><span className="muted" style={{ display: 'block' }}>{row.detail}</span></span>
            <span className="chip" aria-hidden>{t('edit')}</span>
          </button>
        ))
      )}
      <Sheet open={!!r.editing} onClose={r.cancel} title={t(`tab_${resource}`)}
        footer={<>
          <button className="btn primary grow" data-testid="save" disabled={action.busy} onClick={() => void save()}>{t('save')}</button>
          {r.canDelete && r.editing?.id && <button className="btn danger" disabled={action.busy} onClick={() => void action.run(() => r.remove(r.editing!.id!), t('saved'))}>{t('delete')}</button>}
        </>}>
        {r.editing && <Fields fields={r.fields} form={r.editing.form} change={r.change} />}
      </Sheet>
    </section>
  );
}

// ---------- reports ----------

/** Single-series columns: one hue, the peak labelled, every value on hover and in the table below. */
function Columns({ data, format }: { data: Array<{ key: string; label: string; value: number }>; format: (n: number) => string }) {
  const { t } = useLang();
  const max = Math.max(1, ...data.map((d) => d.value));
  const peak = data.findIndex((d) => d.value === max);
  const step = Math.ceil(data.length / 8);
  if (!data.some((d) => d.value)) return <Empty />;
  return (
    <>
      <div dir="ltr">
        <div className="columns">
          {data.map((d, i) => (
            <div key={d.key} title={`${d.label}: ${format(d.value)}`}>
              {i === peak && <span style={{ whiteSpace: 'nowrap' }}>{format(d.value)}</span>}
              <i style={{ height: `${(d.value / max) * 82}%` }} />
            </div>
          ))}
        </div>
        <div className="axis">{data.map((d, i) => <span key={d.key}>{i % step === 0 ? d.label : ''}</span>)}</div>
      </div>
      <details>
        <summary>{t('tableView')}</summary>
        <table className="data"><tbody>{data.filter((d) => d.value).map((d) => <tr key={d.key}><th>{d.label}</th><td>{format(d.value)}</td></tr>)}</tbody></table>
      </details>
    </>
  );
}

function Bars({ data }: { data: Array<{ label: string; value: number; text: string }> }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <Empty />;
  return (
    <div className="hbars">
      {data.map((d) => (
        <div key={d.label} title={`${d.label}: ${d.text}`}>
          <p className="row between"><span>{d.label}</span><span className="muted">{d.text}</span></p>
          <div className="track"><i style={{ width: `${(d.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function Reports() {
  const { range, setRange, report, ratings, shifts } = useReports();
  const { t, name, money, date, time } = useLang();
  const r: Report | undefined = report.data;
  const whole = (n: number) => money(Math.round(n / 100) * 100);
  return (
    <section className="stack">
      <div className="row">{RANGES.map((x) => <button key={x.key} className="chip" aria-pressed={range === x.key} onClick={() => setRange(x.key)}>{t(x.key)}</button>)}</div>
      {report.error && !r ? <Failed error={report.error} retry={report.reload} /> : !r ? <Loading /> : (
        <>
          <div className="kpis">
            <div className="kpi hero-kpi"><span>{t('sales')}</span><strong data-testid="kpi-sales">{money(r.sales)}</strong></div>
            <div className="kpi"><span>{t('collected')}</span><strong>{money(r.collected)}</strong></div>
            <div className="kpi"><span>{t('ordersCount')}</span><strong data-testid="kpi-orders">{r.ordersCount}</strong></div>
            <div className="kpi"><span>{t('avgTicket')}</span><strong>{money(r.averageTicket)}</strong></div>
            <div className="kpi"><span>{t('prepTime')}</span><strong>{r.avgPrepMinutes ?? '—'}</strong></div>
            <div className="kpi"><span>{t('avgRating')}</span><strong>{r.avgRating ? `${r.avgRating.toFixed(1)} ★ (${r.ratingsCount})` : '—'}</strong></div>
          </div>
          <h3>{t('moneyLeaks')}</h3>
          <div className="kpis">
            <div className="kpi"><span>{t('cancellations')}</span><strong>{r.cancelledCount} · {money(r.cancelledValue)}</strong></div>
            <div className="kpi"><span>{t('discounts')}</span><strong>{money(r.discounts)}</strong></div>
            <div className="kpi"><span>{t('refunds')}</span><strong>{money(r.refunds)}</strong></div>
            <div className="kpi"><span>{t('wasteCost')}</span><strong>{money(r.wasteCost)}</strong></div>
            <div className="kpi"><span>{t('ingredientCost')}</span><strong>{money(r.ingredientCost)}</strong></div>
            <div className="kpi"><span>{t('shiftDiff')}</span><strong>{money(r.shiftDifference)}</strong></div>
          </div>
          <div className="charts">
            <div className="card stack"><h3>{t('salesByDay')}</h3>
              <Columns format={whole} data={r.byDay.map((d) => ({ key: d.date, label: `${Number(d.date.slice(8))}/${Number(d.date.slice(5, 7))}`, value: d.sales }))} />
            </div>
            <div className="card stack"><h3>{t('byHour')}</h3>
              <Columns format={(n) => String(n)} data={r.byHour.map((h) => ({ key: String(h.hour), label: `${h.hour}:00`, value: h.orders }))} />
            </div>
            <div className="card stack"><h3>{t('topItems')}</h3>
              <Bars data={r.topItems.map((i) => ({ label: name(i as Named), value: i.sales, text: `×${i.qty} · ${money(i.sales)}` }))} />
            </div>
            <div className="card stack"><h3>{t('byMethod')}</h3>
              <Bars data={r.byMethod.map((m) => ({ label: t(`m_${m.method}`), value: m.amount, text: money(m.amount) }))} />
            </div>
            <div className="card stack"><h3>{t('shifts')}</h3>
              {!shifts.data?.length ? <Empty /> : shifts.data.slice(0, 8).map((s) => (
                <div key={s.id} className="line"><span className="grow">{s.userName}<span className="muted" style={{ display: 'block' }}>{date(s.openedAt)} {time(s.openedAt)}</span></span>
                  <span style={{ textAlign: 'end' }}><span className="muted" style={{ display: 'block' }}>{t(s.difference === null ? 'expectedCash' : 'difference')}</span>{money(s.difference ?? s.expectedCash)}</span></div>
              ))}
            </div>
            <div className="card stack"><h3>{t('ratings')}</h3>
              {!ratings.data?.length ? <Empty /> : ratings.data.slice(0, 8).map((x) => (
                <div key={x.id} className="line"><span className="grow">{x.comment || t('orderNo', { n: x.orderNumber })}<span className="muted" style={{ display: 'block' }}>{date(x.at)}</span></span>
                  <span aria-label={`${x.stars}/5`}>{'★'.repeat(x.stars)}</span></div>
              ))}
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
      <div className="row between">
        <h2>{t('tab_menu')}</h2>
        <button className="btn solid" data-testid="add-new" disabled={!data?.categories.length} onClick={() => void action.run(() => m.open(null))}>+ {t('addNew')}</button>
      </div>
      {m.menu.error && !data ? <Failed error={m.menu.error} retry={m.menu.reload} /> : !data ? <Loading /> : data.categories.map((c) => (
        <div key={c.id} className="stack">
          <h3>{name(c)}</h3>
          {data.items.filter((i) => i.categoryId === c.id).map((i) => (
            <div key={i.id} className={`admin-row${i.active ? '' : ' muted-row'}`}>
              <Dish id={i.imageId} alt="" className="thumb" />
              <span className="grow"><b>{name(i)}</b><span className="muted" style={{ display: 'block' }}>{money(i.price)}{!i.available && ` · ${t('soldOut')}`}</span></span>
              <button className="chip" disabled={action.busy} onClick={() => void action.run(() => m.setAvailable(i.id, !i.available))}>{t(i.available ? 'soldOut' : 'available')}</button>
              <button className="chip" data-testid={`edit-${i.nameEn}`} disabled={action.busy} onClick={() => void action.run(() => m.open(i))}>{t('edit')}</button>
            </div>
          ))}
        </div>
      ))}
      <Sheet open={!!d} onClose={m.close} title={d ? (lang === 'ar' ? d.nameAr : d.nameEn) || t('addNew') : ''} wide
        footer={d && <>
          <button className="btn primary grow" data-testid="save" disabled={action.busy} onClick={() => void action.run(async () => { const e = await m.save(); toast(e ?? t('saved'), e ? 'alert' : 'success'); })}>{t('save')}</button>
          {d.id && <button className="btn danger" disabled={action.busy} onClick={() => void action.run(() => m.hide(d.id!), t('saved'))}>{t('delete')}</button>}
        </>}>
        {d && (
          <>
            {(['nameAr', 'nameEn', 'descAr', 'descEn'] as const).map((k) => (
              <label key={k} className="field">{t(k)}<input data-testid={`field-${k}`} value={d[k]} onChange={(e) => m.patch({ [k]: e.target.value })} /></label>
            ))}
            <label className="field">{t('price')}<input data-testid="field-price" inputMode="decimal" value={d.price} onChange={(e) => m.patch({ price: e.target.value })} /></label>
            <label className="field">{t('category')}<select value={d.categoryId} onChange={(e) => m.patch({ categoryId: e.target.value })}>{data?.categories.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}</select></label>
            <label className="field">{t('station')}<select value={d.stationId} onChange={(e) => m.patch({ stationId: e.target.value })}>{m.stations.map((s) => <option key={s.id} value={s.id}>{name(s)}</option>)}</select></label>
            <label className="field">{t('course')}<select value={d.course} onChange={(e) => m.patch({ course: e.target.value })}>{COURSES.map((c) => <option key={c} value={c}>{t(`course_${c}`)}</option>)}</select></label>
            <div className="row" role="group" aria-label={t('tags')}>{ITEM_TAGS.map((tag) => <button key={tag} className="chip" aria-pressed={d.tags.includes(tag)} onClick={() => m.toggleTag(tag)}>{t(`tag_${tag}`)}</button>)}</div>
            <div className="row nowrap">
              <Dish id={d.imageId} alt="" className="thumb" />
              <label className="field grow">{t('upload')}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; if (file) void action.run(() => m.upload(file), t('saved')); }} />
              </label>
            </div>

            <h3>{t('options')}</h3>
            {d.groups.map((g, i) => (
              <fieldset key={i} className="card stack">
                <div className="row nowrap">
                  <input aria-label={t('nameAr')} placeholder={t('nameAr')} value={g.nameAr} onChange={(e) => setGroup(i, { nameAr: e.target.value })} />
                  <input aria-label={t('nameEn')} placeholder={t('nameEn')} value={g.nameEn} onChange={(e) => setGroup(i, { nameEn: e.target.value })} />
                  <button className="btn danger" aria-label={t('delete')} onClick={() => m.patch({ groups: d.groups.filter((_, x) => x !== i) })}>×</button>
                </div>
                <div className="row nowrap">
                  <label className="field grow">{t('minSelect')}<input inputMode="numeric" value={g.minSelect} onChange={(e) => setGroup(i, { minSelect: Number(e.target.value.replace(/\D/g, '')) })} /></label>
                  <label className="field grow">{t('maxSelect')}<input inputMode="numeric" value={g.maxSelect} onChange={(e) => setGroup(i, { maxSelect: Number(e.target.value.replace(/\D/g, '')) })} /></label>
                </div>
                {g.modifiers.map((o, j) => (
                  <div key={j} className="row nowrap">
                    <input aria-label={t('nameAr')} placeholder={t('nameAr')} value={o.nameAr} onChange={(e) => setOption(i, j, { nameAr: e.target.value })} />
                    <input aria-label={t('nameEn')} placeholder={t('nameEn')} value={o.nameEn} onChange={(e) => setOption(i, j, { nameEn: e.target.value })} />
                    <input aria-label={t('price')} inputMode="decimal" style={{ maxWidth: 90 }} value={o.price} onChange={(e) => setOption(i, j, { price: e.target.value })} />
                    <button className="btn danger" aria-label={t('delete')} onClick={() => setGroup(i, { modifiers: g.modifiers.filter((_, x) => x !== j) })}>×</button>
                  </div>
                ))}
                <button className="btn" onClick={() => setGroup(i, { modifiers: [...g.modifiers, { nameAr: '', nameEn: '', price: '0' }] })}>+ {t('addOption')}</button>
              </fieldset>
            ))}
            <button className="btn" onClick={m.addGroup}>+ {t('addGroup')}</button>

            {can('inventory.manage') && (
              <>
                <h3>{t('recipe')}</h3>
                {d.recipe.map((r, i) => (
                  <div key={i} className="row nowrap">
                    <select aria-label={t('ingredient')} value={r.ingredientId} onChange={(e) => setLine(i, { ingredientId: e.target.value })}>
                      <option value="">{t('ingredient')}</option>
                      {m.ingredients.map((x) => <option key={x.id} value={x.id}>{x.name} ({unitName(x.unit, lang)})</option>)}
                    </select>
                    <input aria-label={t('qty')} placeholder={t('qty')} inputMode="numeric" style={{ maxWidth: 110 }} value={r.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/\D/g, '') })} />
                    <button className="btn danger" aria-label={t('delete')} onClick={() => m.patch({ recipe: d.recipe.filter((_, x) => x !== i) })}>×</button>
                  </div>
                ))}
                <button className="btn" onClick={() => m.patch({ recipe: [...d.recipe, { ingredientId: '', qty: '' }] })}>+ {t('ingredient')}</button>
              </>
            )}
          </>
        )}
      </Sheet>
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
      <label className="field">{t('qrBase')}<input dir="ltr" data-testid="qr-base" value={base} onChange={(e) => setBase(e.target.value)} /></label>
      <button className="btn solid" onClick={() => {
        document.body.classList.add('print-qr');
        window.addEventListener('afterprint', () => document.body.classList.remove('print-qr'), { once: true });
        window.print();
      }}>{t('printQr')}</button>
      {!tables.data ? <Loading /> : (
        <div className="qr-grid">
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
    <div className="card qr-card" data-testid={`qr-${table.label}`} data-url={url}>
      <h3>{t('table')} {table.label}</h3>
      {src && <img src={src} alt={url} />}
      <p>{t('scanToOrder')}</p>
      <button className="chip no-print" disabled={busy} onClick={rotate}>{t('rotate')}</button>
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
        <details key={role.id} className="card">
          <summary><b>{lang === 'ar' ? role.nameAr : role.nameEn}</b> · {role.permissions.length}</summary>
          <div className="row">
            {r.permissions.map((p) => (
              <button key={p} className="chip" aria-pressed={role.permissions.includes(p)} disabled={action.busy} dir="ltr"
                onClick={() => void action.run(() => r.toggle(role, p), t('saved'))}>{p}</button>
            ))}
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
  const moves = useLive(token ? 'movements' : null, () => api<Array<{ id: string; name: string; unit: IngredientView['unit']; delta: number; reason: string; note: string | null; at: string }>>('/admin/movements'), ['stock', 'orders']);
  const [form, setForm] = useState({ id: '', type: 'PURCHASE' as 'PURCHASE' | 'WASTE' | 'ADJUST', qty: '', note: '' });
  const qty = Number(form.qty);
  const valid = !!form.id && Number.isInteger(qty) && qty !== 0 && (form.type === 'ADJUST' || qty > 0);
  return (
    <section className="stack">
      <h2>{t('movements')}</h2>
      <div className="card stack">
        <select aria-label={t('ingredient')} data-testid="stock-ingredient" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })}>
          <option value="">{t('ingredient')}</option>
          {ingredients.data?.map((i) => <option key={i.id} value={i.id}>{i.name} ({unitName(i.unit, lang)})</option>)}
        </select>
        <div className="row">
          {(['PURCHASE', 'WASTE', 'ADJUST'] as const).map((k) => <button key={k} className="chip grow" aria-pressed={form.type === k} onClick={() => setForm({ ...form, type: k })}>{t(k === 'PURCHASE' ? 'purchase' : k === 'WASTE' ? 'waste' : 'adjust')}</button>)}
        </div>
        <div className="row nowrap">
          <input aria-label={t('qty')} placeholder={t('qty')} data-testid="stock-qty" dir="ltr" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
          <input aria-label={t('note')} placeholder={t('reason')} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <button className="btn solid" data-testid="stock-save" disabled={!valid || action.busy} onClick={() => void action.run(async () => {
          await api(`/admin/ingredients/${form.id}/stock`, { type: form.type, qty, note: form.note || undefined });
          setForm({ ...form, qty: '', note: '' });
          await Promise.all([ingredients.reload(), moves.reload()]);
        }, t('saved'))}>{t('save')}</button>
      </div>
      {moves.data?.slice(0, 20).map((x) => (
        <div key={x.id} className="line"><span className="grow">{x.name}<span className="muted" style={{ display: 'block' }}>{date(x.at)} {time(x.at)}{x.note ? ` · ${x.note}` : ''}</span></span>
          <span dir="ltr">{x.delta > 0 ? '+' : ''}{x.delta} {unitName(x.unit, lang)}</span></div>
      ))}
    </section>
  );
}

// ---------- audit, settings ----------

function Audit() {
  const audit = useAudit();
  const { t, money, date, time, lang } = useLang();
  if (audit.error && !audit.data) return <Failed error={audit.error} retry={audit.reload} />;
  if (!audit.data) return <Loading />;
  if (!audit.data.length) return <Empty />;
  return (
    <section>
      {audit.data.map((e) => (
        <div key={e.id} className="line" data-testid="audit-row">
          <span className="grow"><b>{auditAction(e.action, lang)}</b> · {e.userName}<span className="muted" style={{ display: 'block' }}>{auditDetail(e, money)}</span></span>
          <span className="muted">{date(e.at)} {time(e.at)}</span>
        </div>
      ))}
      <p className="muted">{t('tab_audit')}: {audit.data.length}</p>
    </section>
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
    <section className="card stack">
      <Fields fields={SETTINGS_FIELDS} form={s.form} change={s.change} />
      <p className="muted">{t('orderOnline')}: <a href={`/r/${slug}`} dir="ltr">/r/{slug}</a></p>
      <button className="btn primary" data-testid="save" disabled={action.busy} onClick={() => void action.run(() => s.save(), t('saved'))}>{t('save')}</button>
    </section>
  );
}
