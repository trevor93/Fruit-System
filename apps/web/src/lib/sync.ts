// Offline sync on the live site (section 13): send what waits, then fetch what others wrote. Runs after every write,
// every 20 seconds, when the network returns and when the app is opened again.
import { mergeRows, type Table } from '@fruit/shared';
import { rpc } from './cloud';
import { db, getMeta, setMeta, type Refused, type StoredOp } from './db';
import { setOnQueued, useApp, type SyncState } from './store';

const BATCH = 400;
let started = false;
let running: Promise<void> | null = null;
let again = false;

const show = async (state: SyncState) => { const waiting = await db.ops.count(); useApp.setState({ sync: { state: state === 'synced' && waiting ? 'pending' : state, waiting } }); };

/** Each change goes out as the person who made it, in the order things happened: a sale on credit after the customer it
 *  belongs to. The server checks that person's rights. */
async function push(me: string): Promise<boolean> {
  for (;;) {
    const next = await db.ops.orderBy('n').limit(BATCH).toArray();
    if (!next[0]) return true;
    const by = next[0].by ?? me;
    const turn = next.findIndex((o) => (o.by ?? me) !== by);
    const ops: StoredOp[] = turn < 0 ? next : next.slice(0, turn);
    const r = await rpc(by, 'push_ops', { ops: ops.map(({ n: _n, by: _b, ...o }) => o) });
    if (!r.ok) {
      // Their pass has ended: their changes wait until they type their PIN with the network on.
      return false;
    }
    const refused = ((r.body.refused ?? []) as Array<{ op_id: string; reason: string }>).flatMap((x) => { const op = ops.find((o) => o.op_id === x.op_id); return op ? [{ ...x, op }] : []; });
    await db.transaction('rw', db.ops, db.meta, async () => {
      if (refused.length) await setMeta('refused', [...((await getMeta<Refused[]>('refused')) ?? []), ...refused]);
      await db.ops.bulkDelete(ops.map((o) => o.n as number));
    });
    if (refused.length) {
      useApp.setState((s) => ({ refused: [...s.refused, ...refused] }));
      useApp.getState().toast(useApp.getState().lang === 'sw' ? 'Seva imekataa mabadiliko. Angalia Taarifa.' : 'The server did not accept a change. See Alerts.', 'err');
    }
  }
}
/** A row whose own change still waits here is left for later, and so is the place in the server's list: fetching on
 *  would skip the other phone's version for good. */
async function pull(me: string): Promise<boolean> {
  for (;;) {
    const since = (await getMeta<number>('cursor')) ?? 0;
    const r = await rpc(me, 'pull', { since });
    if (!r.ok) return false;
    const rows = (r.body.rows ?? []) as Array<{ entity: Table; payload: { id: string } }>;
    if (rows.length) {
      const waiting = new Set((await db.ops.toArray()).map((o) => o.entity_id));
      await db.rows.bulkPut(rows.filter((x) => !waiting.has(x.payload.id)).map((x) => ({ k: `${x.entity}:${x.payload.id}`, e: x.entity, p: x.payload })));
      useApp.setState((s) => ({ data: mergeRows(s.data, rows, waiting) }));
      if (rows.some((x) => waiting.has(x.payload.id))) return false;
    }
    await setMeta('cursor', Number(r.body.cursor ?? since));
    if (!r.body.more) return true;
  }
}
async function once(): Promise<void> {
  const me = useApp.getState().userId;
  if (!me) return;
  if (!navigator.onLine) return show('offline');
  await show('syncing');
  const sent = await push(me);
  const got = await pull(me);
  await show(sent && got ? 'synced' : navigator.onLine ? 'pending' : 'offline');
}
export function flush(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => { do { again = false; await once().catch(() => show('pending')); } while (again); })().finally(() => { running = null; });
  return running;
}
export const pullNow = flush;
/** The refused changes, once more, after whatever was wrong has been put right. */
export async function sendAgain(): Promise<void> {
  await db.transaction('rw', db.ops, db.meta, async () => {
    await db.ops.bulkAdd(((await getMeta<Refused[]>('refused')) ?? []).map(({ op: { n: _n, ...op } }) => op));
    await setMeta('refused', []);
  });
  useApp.setState({ refused: [] });
  await flush();
}
export async function clearRefused(): Promise<void> { await setMeta('refused', []); useApp.setState({ refused: [] }); }
export function startSync(): void {
  void flush();
  if (started) return;
  started = true;
  setOnQueued(() => void flush());
  setInterval(() => { if (document.visibilityState === 'visible') void flush(); }, 20_000);
  window.addEventListener('online', () => void flush());
  window.addEventListener('offline', () => void show('offline'));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void flush(); });
  useApp.subscribe((s, p) => { if (s.userId && s.userId !== p.userId) void flush(); });
}
