// The buying plan for tomorrow (section 7.7): what really sells, minus what is still good, in whole packs.
import { addDays, businessDay, weekday } from './money';
import { onHand, received, undoneBatches } from './stock';
import { biz, type FruitData, type Pack } from './types';

const OUT = new Set(['sale', 'markdown_sale', 'to_cut']);
export interface Velocity { perDay: number; byWeekday: number[]; stockouts: string[]; days: number }
const cache = new WeakMap<FruitData['stock_moves'], Map<string, Velocity>>();

/**
 * Units sold per day over the last 28 days, the same weekday counted twice. A day the fruit ran out counts as "at
 * least": never less than the average of the days it did not run out.
 */
export function velocity(d: FruitData, productId: string, forDay: string, window = 28): Velocity {
  const key = `${productId}|${forDay}|${window}|${d.batches.length}`;
  const m = cache.get(d.stock_moves) ?? new Map<string, Velocity>();
  cache.set(d.stock_moves, m);
  const hit = m.get(key);
  if (hit) return hit;
  const start = biz(d).business_day_start;
  const from = addDays(forDay, -window);
  const sold = new Map<string, number>();
  const change = new Map<string, number>();
  // What was thrown away or lost each day, less what came back: such a day did not run out by selling.
  const lost = new Map<string, number>();
  const bump = (x: Map<string, number>, k: string, v: number) => x.set(k, (x.get(k) ?? 0) + v);
  let stock = 0;
  for (const b of d.batches) {
    if (b.product_id !== productId) continue;
    const day = businessDay(b.received_at, start);
    if (day < from) stock += b.qty_in; else bump(change, day, b.qty_in);
  }
  for (const x of d.stock_moves) {
    if (x.product_id !== productId || !x.batch_id) continue;
    const day = businessDay(x.at, start);
    if (day < from) stock += x.qty; else bump(change, day, x.qty);
    // A sale that was taken back brings its fruit home: it was not sold.
    if (day >= from && (OUT.has(x.kind) || (x.kind === 'return' && x.line_id))) bump(sold, day, -x.qty);
    else if (x.reason !== 'short' && x.reason !== 'counted') bump(lost, day, x.qty);
  }
  const open = new Set(d.sales.map((s) => businessDay(s.created_at, start)));
  const rows: Array<{ day: string; v: number; out: boolean }> = [];
  for (let day = from; day < forDay; day = addDays(day, 1)) {
    stock += change.get(day) ?? 0;
    if (open.has(day)) rows.push({ day, v: sold.get(day) ?? 0, out: stock <= 0 && (sold.get(day) ?? 0) > 0 && (lost.get(day) ?? 0) >= 0 });
  }
  const first = rows.findIndex((r) => r.v > 0);
  const used = first < 0 ? [] : rows.slice(first);
  const good = used.filter((r) => !r.out);
  const avg = good.length ? good.reduce((a, r) => a + r.v, 0) / good.length : 0;
  const val = (r: { v: number; out: boolean }) => (r.out ? Math.max(r.v, avg) : r.v);
  const wd = weekday(forDay);
  const w = (r: { day: string }) => (weekday(r.day) === wd ? 2 : 1);
  const weights = used.reduce((a, r) => a + w(r), 0);
  const byWeekday = Array.from({ length: 7 }, (_, k) => { const xs = used.filter((r) => weekday(r.day) === k); return xs.length ? xs.reduce((a, r) => a + val(r), 0) / xs.length : 0; });
  const v = { perDay: weights ? used.reduce((a, r) => a + w(r) * val(r), 0) / weights : 0, byWeekday, stockouts: used.filter((r) => r.out).map((r) => r.day), days: used.length };
  m.set(key, v);
  return v;
}

export interface BuyLine { product_id: string; demand: number; reserved: number; usable: number; packs: number; pack: Pack; units: number; cost_kes: number | null; stockouts: number }
export interface BuyPlan { day: string; lines: BuyLine[]; budget_kes: number }

/** Units reserved by the orders of a day that are not packed yet: packing takes the fruit out of stock. */
export function reserved(d: FruitData, day: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const o of d.orders) {
    if (o.scheduled_for !== day || o.status !== 'new') continue;
    for (const i of o.items) for (const u of i.units) out.set(u.product_id, (out.get(u.product_id) ?? 0) + u.qty * i.qty);
  }
  return out;
}

export function buyingPlan(d: FruitData, day: string): BuyPlan {
  const buffer = biz(d).settings.plan_buffer_pct / 100;
  const orders = reserved(d, day);
  const lines: BuyLine[] = [];
  const undone = undoneBatches(d);
  for (const p of d.products) {
    if (!p.active || p.kind !== 'fruit') continue;
    const v = velocity(d, p.id, day);
    const res = orders.get(p.id) ?? 0;
    const demand = v.perDay * (1 + buffer) + res;
    const batches = d.batches.filter((b) => b.product_id === p.id && !undone.has(b.id));
    const usable = batches.filter((b) => b.sell_by >= day).reduce((a, b) => a + Math.max(0, onHand(d, b)), 0);
    const need = Math.ceil(demand - usable);
    if (need <= 0) continue;
    const last = batches.filter((b) => b.unit_cost_kes_milli).sort((a, b) => b.received_at.localeCompare(a.received_at))[0];
    const line = last?.purchase_line_id ? d.purchase_lines.find((l) => l.id === last.purchase_line_id) : undefined;
    // Bought loose: the pack is one piece, or one kilo.
    const size = line?.pack === 'piece' ? (p.stock_unit === 'gram' ? 1000 : 1) : line && last && line.packs > 0 ? Math.max(1, Math.round(received(d, last) / line.packs)) : p.pieces_per_crate_hint ?? need;
    const packs = Math.ceil(need / size);
    lines.push({
      product_id: p.id, demand: Math.round(demand), reserved: res, usable, packs, pack: line?.pack ?? 'crate', units: packs * size,
      cost_kes: last?.unit_cost_kes_milli ? Math.round((packs * size * last.unit_cost_kes_milli) / 1000) : null, stockouts: v.stockouts.length,
    });
  }
  lines.sort((a, b) => (b.cost_kes ?? 0) - (a.cost_kes ?? 0));
  return { day, lines, budget_kes: lines.reduce((a, l) => a + (l.cost_kes ?? 0), 0) };
}
