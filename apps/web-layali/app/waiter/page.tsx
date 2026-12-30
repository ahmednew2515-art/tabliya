'use client';
import { useState } from 'react';
import { elapsed, useAction, useFloor, useLang, useNow, useOutbox, usePwa, useStaff } from '@tabliya/api-client';
import type { FloorTable } from '@tabliya/contracts';
import { Outbox, Pos } from '@/components/pos';
import { StaffScreen } from '@/components/staff';
import { Empty, Failed, Loading, Panel } from '@/components/ui';

export default function WaiterPage() {
  return <StaffScreen permission="floor.use" screen="floor" path="/waiter"><Floor /></StaffScreen>;
}

function Floor() {
  usePwa();
  const f = useFloor();
  const { token, me, can } = useStaff();
  const { t, money } = useLang();
  const now = useNow(10_000);
  const action = useAction();
  const outbox = useOutbox(token, me!.id);
  const [openId, setOpenId] = useState<string | null>(null);
  const [orderFor, setOrderFor] = useState<string | null>(null);
  const table = f.tables.data?.find((x) => x.id === openId) ?? null;
  const state = (x: FloorTable) => !x.session ? 'free' : x.session.billRequested || f.calls.data?.some((c) => c.tableId === x.id) ? 'attention' : !x.session.verified ? 'pending' : 'busy';
  const after = async () => { await Promise.all([f.tables.reload(), f.calls.reload()]); };

  return (
    <main className="pad stack">
      <Outbox outbox={outbox} />
      {(!!f.calls.data?.length || !!f.ready.length) ? (
        <div className="alerts">
          {f.calls.data?.map((c) => (
            <div key={c.id} className="alert-card rose" data-testid="call">
              <strong>{t('table')} {c.tableLabel}</strong>
              <span>{t(c.type === 'BILL' ? 'askBill' : 'callWaiter')} · {elapsed(c.createdAt, now).minutes}′</span>
              <button className="ghost" data-testid="call-done" disabled={action.busy} onClick={() => void action.run(() => f.answer(c.id))}>{t('done')}</button>
            </div>
          ))}
          {f.ready.map((o) => (
            <div key={o.id} className="alert-card teal" data-testid="ready-order" data-number={o.number}>
              <strong>{t('table')} {o.tableLabel}</strong>
              <span>{t('readyToServe')} · #{o.number}</span>
              <button className="cta" data-testid="serve" disabled={action.busy} onClick={() => void action.run(async () => { await f.serve(o.id); await after(); })}>{t('markServed')}</button>
            </div>
          ))}
        </div>
      ) : <p className="soft">{t('noCalls')}</p>}
      {f.tables.error && !f.tables.data ? <Failed error={f.tables.error} retry={f.tables.reload} /> : !f.tables.data ? <Loading /> : !f.tables.data.length ? <Empty /> : (
        <div className="floor">
          {f.tables.data.map((x) => (
            <button key={x.id} className={`spot ${state(x)}`} data-testid={`table-${x.label}`} onClick={() => setOpenId(x.id)}>
              <b className={x.label.length > 3 ? 'long' : undefined}>{x.label}</b>
              <span>{x.session ? money(x.session.total - x.session.paid) : t('free')}</span>
              {x.waiterName && <small>{x.waiterName}</small>}
            </button>
          ))}
        </div>
      )}
      <Panel open={!!table} onClose={() => setOpenId(null)} title={table ? `${t('table')} ${table.label}` : ''}>
        {table && (
          <>
            {table.session ? (
              <>
                {!table.session.verified && <p className="notice">{t('unverified')}</p>}
                <dl className="sums">
                  <div><dt>{t('total')}</dt><dd>{money(table.session.total)}</dd></div>
                  <div className="grand"><dt>{t('remaining')}</dt><dd>{money(table.session.total - table.session.paid)}</dd></div>
                </dl>
                <ul>{table.session.orders.map((o) => <li key={o.id} className="entry"><span className="grow">{t('orderNo', { n: o.number })}</span><span className="pill amber">{t(`st_${o.status}`)}</span></li>)}</ul>
              </>
            ) : <p className="soft">{t('free')}</p>}
            {can('orders.create') && <button className="cta" data-testid="take-order" onClick={() => { setOrderFor(table.id); setOpenId(null); }}>{t('takeOrder')}</button>}
            {table.session && (
              <>
                <label className="input">{t('moveMerge')}
                  <select value="" data-testid="move-table" disabled={action.busy} onChange={(e) => { const to = e.target.value; if (to) void action.run(async () => { await f.move(table.session!.id, to); await after(); setOpenId(to); }, t('saved')); }}>
                    <option value="">{t('moveTo')}</option>
                    {f.tables.data?.filter((x) => x.id !== table.id).map((x) => <option key={x.id} value={x.id}>{t('table')} {x.label}{x.session ? ` (${t('busy')})` : ''}</option>)}
                  </select>
                </label>
                <button className="ghost" disabled={action.busy} data-testid="close-table" onClick={() => void action.run(async () => { await f.close(table.session!.id); await after(); setOpenId(null); }, t('saved'))}>{t('closeTable')}</button>
              </>
            )}
          </>
        )}
      </Panel>
      <Pos open={!!orderFor} onClose={() => setOrderFor(null)} outbox={outbox} tables={f.tables.data ?? []} tableId={orderFor ?? undefined} />
    </main>
  );
}
