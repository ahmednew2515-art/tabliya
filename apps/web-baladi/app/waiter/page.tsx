'use client';
import { useState } from 'react';
import { elapsed, useAction, useFloor, useLang, useNow, useOutbox, usePwa, useStaff } from '@tabliya/api-client';
import type { FloorTable } from '@tabliya/contracts';
import { Outbox, Pos } from '@/components/pos';
import { StaffScreen } from '@/components/staff';
import { Empty, Failed, Loading, Sheet } from '@/components/ui';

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
  const refresh = () => Promise.all([f.tables.reload(), f.ready.length ? f.calls.reload() : null]);

  const tone = (x: FloorTable) => !x.session ? '' : x.session.billRequested || f.calls.data?.some((c) => c.tableId === x.id) ? ' attention' : !x.session.verified ? ' pending' : ' busy';

  return (
    <main className="page wide stack">
      <Outbox outbox={outbox} />
      <section className="stack">
        <h2>{t('calls')} <span className="count">{f.calls.data?.length ?? 0}</span></h2>
        {f.calls.data && !f.calls.data.length && <p className="muted">{t('noCalls')}</p>}
        {f.calls.data?.map((c) => (
          <div key={c.id} className="card row between" data-testid="call">
            <span className="grow"><b>{t('table')} {c.tableLabel}</b> · {t(c.type === 'BILL' ? 'askBill' : 'callWaiter')} <span className="muted">{elapsed(c.createdAt, now).minutes}′</span></span>
            <button className="btn solid" data-testid="call-done" disabled={action.busy} onClick={() => void action.run(() => f.answer(c.id))}>{t('done')}</button>
          </div>
        ))}
      </section>
      {f.ready.length > 0 && (
        <section className="stack">
          <h2>{t('readyToServe')}</h2>
          {f.ready.map((o) => (
            <div key={o.id} className="card row between" data-testid="ready-order" data-number={o.number}>
              <span className="grow"><b>{t('table')} {o.tableLabel}</b> · #{o.number}</span>
              <button className="btn primary" data-testid="serve" disabled={action.busy} onClick={() => void action.run(async () => { await f.serve(o.id); await f.tables.reload(); })}>{t('markServed')}</button>
            </div>
          ))}
        </section>
      )}
      {f.tables.error && !f.tables.data ? <Failed error={f.tables.error} retry={f.tables.reload} /> : !f.tables.data ? <Loading /> : !f.tables.data.length ? <Empty /> : (
        <div className="tables">
          {f.tables.data.map((x) => (
            <button key={x.id} className={`table-tile${tone(x)}`} data-testid={`table-${x.label}`} onClick={() => setOpenId(x.id)}>
              <b className={x.label.length > 3 ? 'long' : undefined}>{x.label}</b>
              <span>{x.session ? money(x.session.total - x.session.paid) : t('free')}</span>
              {x.waiterName && <span className="muted">{x.waiterName}</span>}
            </button>
          ))}
        </div>
      )}
      <Sheet open={!!table} onClose={() => setOpenId(null)} title={table ? `${t('table')} ${table.label}` : ''}>
        {table && (
          <>
            {table.session ? (
              <>
                {!table.session.verified && <p className="hint">{t('unverified')}</p>}
                <div className="bill">
                  <div><span>{t('total')}</span><span>{money(table.session.total)}</span></div>
                  <div className="total"><span>{t('remaining')}</span><span>{money(table.session.total - table.session.paid)}</span></div>
                </div>
                {table.session.orders.map((o) => <div key={o.id} className="line"><span className="grow">{t('orderNo', { n: o.number })}</span><span className="tag gold">{t(`st_${o.status}`)}</span></div>)}
              </>
            ) : <p className="muted">{t('free')}</p>}
            {can('orders.create') && <button className="btn primary" data-testid="take-order" onClick={() => { setOrderFor(table.id); setOpenId(null); }}>{t('takeOrder')}</button>}
            {table.session && (
              <>
                <label className="field">{t('moveMerge')}
                  <select value="" data-testid="move-table" disabled={action.busy} onChange={(e) => { const to = e.target.value; if (to) void action.run(async () => { await f.move(table.session!.id, to); await refresh(); setOpenId(to); }, t('saved')); }}>
                    <option value="">{t('moveTo')}</option>
                    {f.tables.data?.filter((x) => x.id !== table.id).map((x) => <option key={x.id} value={x.id}>{t('table')} {x.label}{x.session ? ` (${t('busy')})` : ''}</option>)}
                  </select>
                </label>
                <button className="btn" disabled={action.busy} data-testid="close-table" onClick={() => void action.run(async () => { await f.close(table.session!.id); await refresh(); setOpenId(null); }, t('saved'))}>{t('closeTable')}</button>
              </>
            )}
          </>
        )}
      </Sheet>
      <Pos open={!!orderFor} onClose={() => setOrderFor(null)} outbox={outbox} tables={f.tables.data ?? []} tableId={orderFor ?? undefined} />
    </main>
  );
}
