// Offline sync (section 13). Each write is diffed into rows; the rows go to the server in batches that can be sent
// twice without harm. Mutable rows: the newest change wins. Append-only rows: they only ever add up.
import { APPEND_ONLY, TABLES, emptyData, type FruitData, type Table } from './types';

export type Row = { id: string; [k: string]: unknown };
export interface SyncOp { op_id: string; entity: Table; entity_id: string; payload: Row; client_ts: string }

/** The rows that are new or changed, parents first. The records are immutable, so comparing references is enough. */
export function diff(before: FruitData, after: FruitData, ts: string, id: () => string = () => globalThis.crypto.randomUUID()): SyncOp[] {
  const ops: SyncOp[] = [];
  for (const t of TABLES) {
    if (before[t] === after[t]) continue;
    const old = new Map((before[t] as unknown as Row[]).map((r) => [r.id, r]));
    for (const r of after[t] as unknown as Row[]) if (old.get(r.id) !== r) ops.push({ op_id: id(), entity: t, entity_id: r.id, payload: r, client_ts: ts });
  }
  return ops;
}
/** Rows from the server into the phone's copy. Rows with a change still waiting to be sent keep the phone's version. */
export function mergeRows(d: FruitData, rows: Array<{ entity: string; payload: Row }>, waiting: ReadonlySet<string> = new Set()): FruitData {
  const by = new Map<Table, Map<string, Row>>();
  for (const r of rows) {
    if (!(TABLES as readonly string[]).includes(r.entity) || waiting.has(r.payload.id)) continue;
    const t = r.entity as Table;
    by.set(t, (by.get(t) ?? new Map()).set(r.payload.id, r.payload));
  }
  const out = { ...d } as Record<Table, unknown>;
  for (const [t, m] of by) {
    const next = (d[t] as unknown as Row[]).map((r) => { const n = m.get(r.id); m.delete(r.id); return n ? { ...r, ...n } : r; });
    out[t] = [...next, ...m.values()].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  }
  return out as unknown as FruitData;
}

/** The server's rules in memory: the tests and the demo use it; `fruit.push_ops` in SQL does the same. */
export class MemoryServer {
  data = emptyData();
  private seen = new Set<string>();
  private ts = new Map<string, string>();
  private log: Array<{ seq: number; entity: Table; payload: Row }> = [];
  push(ops: SyncOp[]): string[] {
    for (const o of ops) {
      if (this.seen.has(o.op_id)) continue;
      this.seen.add(o.op_id);
      const old = this.ts.get(o.entity_id);
      if (old && (APPEND_ONLY.has(o.entity) || old > o.client_ts)) continue;
      this.ts.set(o.entity_id, o.client_ts);
      this.data = mergeRows(this.data, [o]);
      this.log.push({ seq: this.log.length + 1, entity: o.entity, payload: o.payload });
    }
    return ops.map((o) => o.op_id);
  }
  pull(since: number) {
    return { rows: this.log.filter((l) => l.seq > since), cursor: this.log.length };
  }
}
