// Reports (section 7.12): money, cost of goods, profit, margins, spoilage, stock-outs, busy hours, orders and suppliers.
import { addDays, at, businessDay, daysBetween, hourOf, sum } from './money';
import { velocity } from './plan';
import { liveSales, orderMap, split } from './sales';
import { batchMap, moveCost } from './stock';
import { received } from './engine';
import { windowTime } from './swtime';
import { biz, type ExpenseCategory, type FruitData, type ID, type ItemKind } from './types';

/** Rounded, and never "-0". */
const r0 = (n: number) => Math.round(n) || 0;
export type Period = 'today' | 'yesterday' | 'week' | 'month';
export function periodDays(p: Period, today: string): { from: string; to: string } {
  if (p === 'yesterday') return { from: addDays(today, -1), to: addDays(today, -1) };
  return { from: p === 'today' ? today : addDays(today, p === 'week' ? -6 : -29), to: today };
}
export interface ProductRow { product_id: ID; revenue: number; cost: number; margin: number; margin_pct: number | null; units: number; spoiled: number; spoiled_kes: number; spoil_pct: number; received: number; stockout_days: number; known: boolean }
export interface SupplierRowR { supplier_id: ID; bought_kes: number; received: number; spoiled: number; spoil_pct: number; spoiled_kes: number; prices: Array<{ product_id: ID; unit_milli: number; at: string }>; estimate_pct: number | null }
export interface DayRow { day: string; revenue: number; cash: number; mpesa: number; credit: number; spoiled_kes: number; count: number }
export interface Report {
  from: string; to: string; days: number; revenue: number; count: number; cash: number; mpesa: number; credit: number; by_kind: Partial<Record<ItemKind | 'order', number>>;
  cost_sold: number; cost_lost: number; expenses: number; by_category: Partial<Record<ExpenseCategory, number>>; profit: number; costs_known: boolean;
  spoiled_kes: number; missing_kes: number; given_kes: number; markdown: { revenue: number; units_cost: number; saved: number };
  products: ProductRow[]; suppliers: SupplierRowR[]; hours: number[]; by_day: DayRow[]; best_day: DayRow | null;
  orders: { count: number; total: number; on_time_pct: number | null; unpaid: number; unpaid_kes: number };
  variance: Array<{ staff_id: ID | null; closes: number; total: number; short: number }>;
}

export function report(d: FruitData, from: string, to: string): Report {
  const start = biz(d).business_day_start;
  const day = (t: string) => businessDay(t, start);
  const inside = (t: string) => { const k = day(t); return k >= from && k <= to; };
  const orders = orderMap(d);
  const batches = batchMap(d);
  const sales = liveSales(d.sales).filter((s) => inside(s.created_at));
  const ids = new Set(sales.map((s) => s.id));
  const parts = new Map(sales.map((s) => [s.id, split(s, orders)]));
  const lines = d.sale_lines.filter((l) => ids.has(l.sale_id));
  const items = new Map(d.price_items.map((i) => [i.id, i]));
  const orderSales = new Set(sales.filter((s) => s.order_id).map((s) => s.id));
  const moves = d.stock_moves.filter((m) => inside(m.at));
  const undone = new Set(d.stock_moves.filter((m) => m.ref_type === 'void' && m.reason === 'undo').map((m) => m.ref_id));
  const soldMoves = d.stock_moves.filter((m) => m.ref_type === 'sale' && m.ref_id && ids.has(m.ref_id) && (m.kind === 'sale' || m.kind === 'markdown_sale'));
  const out = (kinds: string[]) => moves.filter((m) => kinds.includes(m.kind) && !undone.has(m.id));
  const cost = (ms: typeof moves) => -sum(ms, (m) => moveCost(m, batches));
  const spoil = out(['spoil']);
  const given = out(['own_use', 'give']);
  // A counted crate changes the cost per piece instead (the money paid is the same), so it is not a loss.
  const missing = moves.filter((m) => m.kind === 'count_adjust' && m.reason !== 'counted');
  const cost_sold = cost(soldMoves);
  const cost_lost = cost(spoil) + cost(given) + cost(missing);
  const exps = d.expenses.filter((e) => !e.deleted_at && e.incurred_on >= from && e.incurred_on <= to);
  const by_category: Report['by_category'] = {};
  for (const e of exps) by_category[e.category] = (by_category[e.category] ?? 0) + e.amount_kes;
  const by_kind: Report['by_kind'] = {};
  for (const l of lines) { const k = orderSales.has(l.sale_id) ? 'order' : items.get(l.price_item_id ?? '')?.kind ?? 'piece'; by_kind[k] = (by_kind[k] ?? 0) + l.line_kes; }
  const revenue = sum(sales, (s) => s.amount_kes);
  const expenses = sum(exps, (e) => e.amount_kes);
  const mdMoves = soldMoves.filter((m) => m.kind === 'markdown_sale');
  const mdRevenue = sum(lines.filter((l) => l.markdown), (l) => l.line_kes);
  const lineProduct = new Map(lines.map((l) => [l.id, l.product_id]));

  const products = d.products.map((p): ProductRow => {
    const sold = soldMoves.filter((m) => (m.line_id ? lineProduct.get(m.line_id) ?? m.product_id : m.product_id) === p.id);
    const sp = spoil.filter((m) => m.product_id === p.id);
    const rec = sum(d.batches.filter((b) => b.product_id === p.id && inside(b.received_at)), (b) => received(d, b));
    const rev = sum(lines.filter((l) => l.product_id === p.id), (l) => l.line_kes);
    const c = cost(sold);
    const spoiled = -sum(sp, (m) => m.qty);
    return {
      product_id: p.id, revenue: rev, cost: r0(c), margin: r0(rev - c), margin_pct: rev > 0 ? r0(((rev - c) / rev) * 100) : null, units: -sum(sold, (m) => m.qty),
      spoiled, spoiled_kes: r0(cost(sp)), spoil_pct: rec > 0 ? r0((spoiled / rec) * 100) : 0, received: rec,
      stockout_days: velocity(d, p.id, addDays(to, 1), daysBetween(from, to) + 1).stockouts.length, known: sold.every((m) => !m.batch_id || batches.get(m.batch_id)?.unit_cost_kes_milli != null),
    };
  }).filter((p) => p.revenue > 0 || p.spoiled > 0 || p.received > 0).sort((a, b) => b.margin - a.margin);

  const lineOf = new Map(d.purchase_lines.map((l) => [l.id, l]));
  const purchaseOf = new Map(d.purchases.filter((p) => !p.deleted_at).map((p) => [p.id, p]));
  const supplierOfBatch = (id: string | null) => purchaseOf.get(lineOf.get(batches.get(id ?? '')?.purchase_line_id ?? '')?.purchase_id ?? '')?.supplier_id;
  const suppliers = d.suppliers.map((s): SupplierRowR => {
    const bs = d.batches.filter((b) => inside(b.received_at) && supplierOfBatch(b.id) === s.id);
    const rec = sum(bs, (b) => received(d, b));
    const sp = d.stock_moves.filter((m) => m.kind === 'spoil' && !undone.has(m.id) && bs.some((b) => b.id === m.batch_id));
    const counted = bs.filter((b) => received(d, b) !== b.qty_in);
    return {
      supplier_id: s.id, bought_kes: sum(bs, (b) => lineOf.get(b.purchase_line_id ?? '')?.cost_kes ?? 0), received: rec, spoiled: -sum(sp, (m) => m.qty), spoiled_kes: r0(cost(sp)),
      spoil_pct: rec > 0 ? r0((-sum(sp, (m) => m.qty) / rec) * 100) : 0,
      prices: bs.filter((b) => b.unit_cost_kes_milli).map((b) => ({ product_id: b.product_id, unit_milli: b.unit_cost_kes_milli as number, at: b.received_at })),
      estimate_pct: counted.length ? r0((sum(counted, (b) => received(d, b) / b.qty_in) / counted.length) * 100) : null,
    };
  }).filter((s) => s.received > 0).sort((a, b) => b.bought_kes - a.bought_kes);

  const hours = Array.from({ length: 24 }, () => 0);
  for (const s of sales) hours[hourOf(s.created_at)] = (hours[hourOf(s.created_at)] ?? 0) + s.amount_kes;
  const rows = new Map<string, DayRow>();
  for (let k = from; k <= to; k = addDays(k, 1)) rows.set(k, { day: k, revenue: 0, cash: 0, mpesa: 0, credit: 0, spoiled_kes: 0, count: 0 });
  for (const s of sales) {
    const r = rows.get(day(s.created_at)) as DayRow;
    const p = parts.get(s.id) as { cash: number; mpesa: number; credit: number };
    r.revenue += s.amount_kes; r.cash += p.cash; r.mpesa += p.mpesa; r.credit += p.credit; r.count++;
  }
  for (const m of spoil) (rows.get(day(m.at)) as DayRow).spoiled_kes -= r0(moveCost(m, batches));
  const by_day = [...rows.values()];
  const due = d.orders.filter((o) => o.scheduled_for >= from && o.scheduled_for <= to && o.status !== 'cancelled');
  const done = due.filter((o) => o.delivered_at);
  const unpaid = due.filter((o) => (o.status === 'delivered' || o.status === 'collected') && o.payment_status !== 'paid');
  const closes = d.cash_sessions.filter((c) => c.status === 'closed' && c.day >= from && c.day <= to);
  return {
    from, to, days: daysBetween(from, to) + 1, revenue, count: sales.length,
    cash: sum([...parts.values()], (p) => p.cash), mpesa: sum([...parts.values()], (p) => p.mpesa), credit: sum([...parts.values()], (p) => p.credit), by_kind,
    cost_sold: r0(cost_sold), cost_lost: r0(cost_lost), expenses, by_category, profit: r0(revenue - cost_sold - cost_lost - expenses),
    costs_known: soldMoves.every((m) => !m.batch_id || batches.get(m.batch_id)?.unit_cost_kes_milli != null),
    spoiled_kes: r0(cost(spoil)), missing_kes: r0(cost(missing)), given_kes: r0(cost(given)),
    // Marked-down fruit would most likely have spoiled: what it brought in is what the markdown saved.
    markdown: { revenue: mdRevenue, units_cost: r0(cost(mdMoves)), saved: mdRevenue },
    products, suppliers, hours, by_day, best_day: by_day.reduce<DayRow | null>((b, r) => (r.revenue > (b?.revenue ?? 0) ? r : b), null),
    orders: {
      count: due.length, total: sum(due, (o) => o.total_kes), unpaid: unpaid.length, unpaid_kes: sum(unpaid, (o) => o.total_kes),
      on_time_pct: done.length ? r0((done.filter((o) => Date.parse(o.delivered_at as string) <= Date.parse(at(o.scheduled_for, windowEnd(o.window)))).length / done.length) * 100) : null,
    },
    variance: [...new Set(closes.map((c) => c.staff_id))].map((id) => { const cs = closes.filter((c) => c.staff_id === id); return { staff_id: id, closes: cs.length, total: sum(cs, (c) => c.variance_kes), short: cs.filter((c) => c.variance_kes < 0).length }; }),
  };
}
/** The end of an order's window: a named window's last hour, or half an hour after an exact time. */
const windowEnd = (w: string): string => {
  const named: Record<string, string> = { asubuhi: '12:00', mchana: '16:00', jioni: '20:00' };
  if (named[w]) return named[w] as string;
  const [h, m] = windowTime(w).split(':').map(Number) as [number, number];
  const t = Math.min(23 * 60 + 59, h * 60 + m + 30);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const cell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : /^[=+@-]\D/.test(s) ? `'${s}` : s; };
export const csv = (head: string[], rows: unknown[][]): string => [head, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
export const reportCsv = (r: Report): string => csv(['Day', 'Sales KES', 'Cash', 'M-Pesa', 'Credit', 'Spoiled KES', 'Number of sales'], r.by_day.map((x) => [x.day, x.revenue, x.cash, x.mpesa, x.credit, x.spoiled_kes, x.count]));
/** Every table as CSV, for "take all my data" (Settings). */
export function exportAll(d: FruitData): Array<{ name: string; csv: string }> {
  return (Object.keys(d) as Array<keyof FruitData>).filter((t) => (d[t] as unknown[]).length).map((t) => {
    const rows = d[t] as unknown as Array<Record<string, unknown>>;
    const head = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    return { name: `${t}.csv`, csv: csv(head, rows.map((r) => head.map((h) => (typeof r[h] === 'object' && r[h] !== null ? JSON.stringify(r[h]) : r[h])))) };
  });
}
