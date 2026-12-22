// Offline sync on the live site (section 13): send what waits, then fetch what others wrote. Runs after every write,
// every 20 seconds, when the network returns and when the app is opened again.
import { mergeRows, type Table } from '@fruit/shared';
import { rpc } from './cloud';
import { db, getMeta, setMeta, type StoredOp } from './db';
import { setOnQueued, useApp, type SyncState } from './store';

const BATCH = 400;
let started = false;
let running: Promise<void> | null = null;
let again = false;

const show = async (state: SyncState) => { const waiting = await db.ops.count(); useApp.setState({ sync: { state: state === 'synced' && waiting ? 'pending' : state, waiting } }); };

/** Each change goes out as the person who made it; the server checks that person's rights. */
async function push(me: string): Promise<boolean> {
  for (;;) {
    const first = await db.ops.orderBy('n').first();
    if (!first) return true;
    const by = first.by ?? me;
    const ops: StoredOp[] = [];
    await db.ops.orderBy('n').limit(BATCH).each((o) => { if (ops.length === 0 || (o.by ?? me) === by) ops.push(o); });
    const r = await rpc(by, 'push_ops', { ops: ops.map(({ n: _n, by: _b, ...o }) => o) });
    if (!r.ok) {
      // Their pass has ended: their changes wait until they type their PIN with the network on.
      return false;
    }
    const refused = (r.body.refused ?? []) as Array<{ op_id: string; reason: string }>;
    if (refused.length) await setMeta('refused', [...((await getMeta<unknown[]>('refused')) ?? []), ...refused.map((x) => ({ ...x, op: ops.find((o) => o.op_id === x.op_id) }))].slice(-100));
    await db.ops.bulkDelete(ops.map((o) => o.n as number));
  }
}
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
