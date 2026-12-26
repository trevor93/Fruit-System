// The phone's own copy (section 13): every row, the changes waiting to be sent, and a few settings. Writes land here
// first, so the market's weak signal never stops a sale.
import Dexie, { type Table as DexieTable } from 'dexie';
import { emptyData, TABLES, type FruitData, type SyncOp, type Table } from '@fruit/shared';

export interface StoredRow { k: string; e: Table; p: { id: string; created_at?: string } }
/** `by`: who made the change, so it is sent with that person's rights. */
export interface StoredOp extends SyncOp { n?: number; by?: string }
/** A change the server did not accept, with its reason. */
export interface Refused { op_id: string; reason: string; op: StoredOp }
class FruitDb extends Dexie {
  rows!: DexieTable<StoredRow, string>;
  ops!: DexieTable<StoredOp, number>;
  meta!: DexieTable<{ k: string; v: unknown }, string>;
  constructor() {
    super('fruit-system');
    this.version(1).stores({ rows: 'k, e', ops: '++n, op_id, entity_id', meta: 'k' });
  }
}
export const db = new FruitDb();

export async function loadData(): Promise<FruitData> {
  const d = emptyData() as unknown as Record<Table, StoredRow['p'][]>;
  const known = new Set<string>(TABLES);
  await db.rows.each((r) => { if (known.has(r.e)) d[r.e].push(r.p); });
  for (const t of TABLES) d[t].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return d as unknown as FruitData;
}
/** The changed rows, and the changes to send, in one transaction: never one without the other. */
export async function saveOps(ops: SyncOp[], queue: boolean, by?: string): Promise<void> {
  if (!ops.length) return;
  await db.transaction('rw', db.rows, db.ops, async () => {
    await db.rows.bulkPut(ops.map((o) => ({ k: `${o.entity}:${o.entity_id}`, e: o.entity, p: o.payload })));
    if (queue) await db.ops.bulkAdd(ops.map((o) => ({ ...o, by })));
  });
}
export const getMeta = async <T>(k: string): Promise<T | undefined> => (await db.meta.get(k))?.v as T | undefined;
export const setMeta = (k: string, v: unknown) => db.meta.put({ k, v });
export const wipe = () => db.transaction('rw', db.rows, db.ops, db.meta, async () => { await Promise.all([db.rows.clear(), db.ops.clear(), db.meta.clear()]); });
