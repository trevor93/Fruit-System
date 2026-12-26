// The phone's own copy and what is sent to the server: nothing a person recorded may be lost on the way.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncOp } from '@fruit/shared';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/cloud', () => ({ rpc }));
vi.stubGlobal('navigator', { onLine: true });
const { db, getMeta, loadData, saveOps, setMeta, wipe } = await import('../src/lib/db');
const { settled, useApp } = await import('../src/lib/store');
const { flush, sendAgain } = await import('../src/lib/sync');
const { emptyData } = await import('@fruit/shared');

const row = (id: string, x = {}) => ({ id, name: id, created_at: `2026-12-01T00:00:0${id.length}Z`, ...x }) as never;
const op = (id: string, x: Partial<SyncOp> = {}): SyncOp => ({ op_id: `op-${id}`, entity: 'customers', entity_id: id, payload: row(id), client_ts: '2026-12-01T10:00:00Z', ...x });
beforeEach(async () => { rpc.mockReset(); await wipe(); useApp.setState({ data: emptyData(), userId: 'asha', refused: [], toasts: [] }); });

describe('saving on the phone', () => {
  it('keeps what a full phone could not take and saves it with the next change', async () => {
    const full = vi.spyOn(db.rows, 'bulkPut').mockRejectedValueOnce(new Error('QuotaExceededError'));
    const add = (id: string) => { const d = useApp.getState().data; useApp.getState().commit({ ...d, customers: [...d.customers, row(id)] }); return settled(); };
    await add('first');
    expect(useApp.getState().toasts.at(-1)?.tone).toBe('err');
    expect((await loadData()).customers).toHaveLength(0);
    await add('second');
    full.mockRestore();
    expect((await loadData()).customers.map((c) => c.id).sort()).toEqual(['first', 'second']);
  });
  it('tries again by itself while the app is open', async () => {
    vi.spyOn(db.rows, 'bulkPut').mockRejectedValueOnce(new Error('QuotaExceededError'));
    const d = useApp.getState().data;
    useApp.getState().commit({ ...d, customers: [row('only')] });
    await settled();
    useApp.getState().tick();
    await settled();
    expect((await loadData()).customers.map((c) => c.id)).toEqual(['only']);
  });
});

describe('sending to the server', () => {
  const sent = () => rpc.mock.calls.filter((c) => c[1] === 'push_ops').map((c) => `${c[0]}:${(c[2].ops as SyncOp[]).map((o) => o.entity_id).join(',')}`);
  const server = (push: (ops: SyncOp[]) => unknown, pull: (since: number) => unknown = (since) => ({ rows: [], cursor: since })) =>
    rpc.mockImplementation(async (_by: string, fn: string, a: { ops: SyncOp[]; since: number }) => { const body = fn === 'push_ops' ? push(a.ops) : pull(a.since); return { ok: body !== null, status: body === null ? 401 : 200, body: body ?? {} }; });

  it('sends in the order things happened, even when people take turns on one phone', async () => {
    await saveOps([op('a1')], true, 'asha');
    await saveOps([op('b1')], true, 'brian');
    await saveOps([op('a2')], true, 'asha');
    server(() => ({ refused: [] }));
    await flush();
    expect(sent()).toEqual(['asha:a1', 'brian:b1', 'asha:a2']);
    expect(await db.ops.count()).toBe(0);
  });
  it('shows a change the server refused, keeps it, and can send it again', async () => {
    await saveOps([op('a1'), op('a2')], true, 'asha');
    server((ops) => ({ refused: ops.filter((o) => o.entity_id === 'a2').map((o) => ({ op_id: o.op_id, reason: 'No such customer.' })) }));
    await flush();
    expect(useApp.getState().refused).toMatchObject([{ op_id: 'op-a2', reason: 'No such customer.', op: { entity_id: 'a2', by: 'asha' } }]);
    expect(await getMeta<unknown[]>('refused')).toHaveLength(1);
    expect(useApp.getState().toasts.at(-1)?.tone).toBe('err');
    server(() => ({ refused: [] }));
    await sendAgain();
    expect(sent().at(-1)).toBe('asha:a2');
    expect(useApp.getState().refused).toEqual([]);
    expect(await db.ops.count()).toBe(0);
  });
  it('never fetches past a row whose own change still waits', async () => {
    await setMeta('cursor', 5);
    await saveOps([op('price')], true, 'brian');
    const theirs = { rows: [{ entity: 'customers', payload: row('price', { name: 'from the other phone' }) }], cursor: 6 };
    server(() => null, (since) => (since < 6 ? theirs : { rows: [], cursor: since }));
    await flush();
    expect(await getMeta('cursor')).toBe(5);
    server(() => ({ refused: [] }), (since) => (since < 6 ? theirs : { rows: [], cursor: since }));
    await flush();
    expect(useApp.getState().data.customers[0]).toMatchObject({ name: 'from the other phone' });
    expect(await getMeta('cursor')).toBe(6);
  });
});
