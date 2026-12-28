// Every write, as a pure function: (data, actor, input) → new data. The screens, the offline assistant and the MCP
// server call the same functions, so a sale is a sale wherever it was made. Corrections are new rows, never edits.
import { businessDay, kes, round5, sum, uid, unitPrice, units as showUnits } from './money';
import { can, canUndo, canUser, type Action } from './permissions';
import { balances, creditCheck, paymentCheck, supplierBalances } from './ledger';
import { matchPayment, suspiciousFlags, type Match, type ParsedMpesa } from './mpesa';
import { named } from './catalogue';
import { nextDue } from './compliance';
import { liveSales, orderMap } from './sales';
import { dates, fifo, landedCosts, onHand, openBatches, priceFrom, productOnHand, received, unitMilli, type Draw, type Ripeness } from './stock';
import { dayMoney, expectedNow } from './cash';
import {
  biz, type Batch, type Business, type ComplianceKind, type CreditRow, type Customer, type Expense, type ExpenseCategory, type FruitData, type ID, type Order,
  type OrderItem, type OrderStatus, type Pack, type PayMethod, type PriceItem, type Product, type Recipe, type Role, type Sale, type SaleLine, type Staff,
  type StockMove, type StockUnit, type Supplier, type SupplierRow, type Table,
} from './types';

/** `letter`: the phone's own letter, which ends the order codes it gives. */
export interface Actor { id: ID | null; role: Role; kind: 'staff' | 'assistant' | 'system'; permissions?: Staff['permissions']; now?: string; letter?: string }
export class WriteError extends Error {
  constructor(public code: string, message: string, public extra?: number) { super(message); }
}
const fail = (code: string, message: string, extra?: number): never => { throw new WriteError(code, message, extra); };
const need = (a: Actor, action: Action) => {
  if (a.role !== 'owner' && !canUser({ role: a.role, permissions: a.permissions ?? {}, active: true }, action)) fail('not_allowed', 'Only the owner can do this.');
};
const now = (a: Actor) => a.now ?? new Date().toISOString();
const base = (a: Actor) => ({ id: uid(), created_at: now(a) });
type Row<T extends Table> = FruitData[T][number];
export const add = <T extends Table>(d: FruitData, t: T, ...rows: Row<T>[]): FruitData => (rows.length ? { ...d, [t]: [...(d[t] as Row<T>[]), ...rows] } : d);
export const patch = <T extends Table>(d: FruitData, t: T, id: ID, p: Partial<Row<T>>): FruitData => ({ ...d, [t]: (d[t] as Row<T>[]).map((r) => (r.id === id ? { ...r, ...p } : r)) });
const find = <T extends Table>(d: FruitData, t: T, id: ID | null | undefined, what: string): Row<T> => (d[t] as Row<T>[]).find((r) => r.id === id) ?? fail('not_found', `${what} was not found.`);
export const audit = (d: FruitData, a: Actor, action: string, entity: string, entity_id: ID | null, diff: unknown = null): FruitData =>
  add(d, 'audit_log', { ...base(a), actor_id: a.id, actor_kind: a.kind, action, entity, entity_id, diff });
const whole = (n: number, what: string, min = 1): number => (Number.isFinite(n) && Math.round(n) >= min ? Math.round(n) : fail('bad_number', `${what} must be ${min} or more.`));

const move = (a: Actor, x: Pick<StockMove, 'product_id' | 'kind' | 'qty'> & Partial<StockMove>): StockMove => ({
  ...base(a), batch_id: null, ref_type: null, ref_id: null, line_id: null, reason: null, photo_path: null, staff_id: a.id, at: now(a), note: null, ...x,
});
/** Take units out of stock, oldest first. More than the book holds: a count_adjust makes up the difference. */
function takeOut(d: FruitData, a: Actor, draws: Draw[], x: Pick<StockMove, 'product_id'> & Partial<StockMove>, kind: (b: Batch | null) => StockMove['kind']): FruitData {
  const rows: StockMove[] = [];
  for (const dr of draws) {
    if (dr.short && dr.batch) rows.push(move(a, { product_id: x.product_id, batch_id: dr.batch.id, kind: 'count_adjust', qty: dr.qty, reason: 'short', ref_type: x.ref_type ?? null, ref_id: x.ref_id ?? null }));
    rows.push(move(a, { ...x, batch_id: dr.batch?.id ?? null, kind: kind(dr.batch), qty: -dr.qty }));
  }
  return add(d, 'stock_moves', ...rows);
}

// ── Selling ────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface SaleItem {
  price_item_id: ID; qty?: number;
  /** For a weight item: the grams on the scale, or the money the customer wants to spend. */
  grams?: number; money?: number;
  /** Sell from this batch first ("yesterday's first", or a marked-down tile). */
  batch_id?: ID | null;
}
export interface PricedLine { item: PriceItem; label: string; qty_items: number; units: number; unit_price_kes: number; line_kes: number; grams: number | null; batch: Batch | null; markdown: boolean }
export function priceLine(d: FruitData, i: SaleItem): PricedLine {
  const item = find(d, 'price_items', i.price_item_id, 'That item');
  const product = d.products.find((p) => p.id === item.product_id) ?? null;
  const batch = i.batch_id ? d.batches.find((b) => b.id === i.batch_id) ?? null : null;
  const price = priceFrom(item, batch, product?.stock_unit === 'piece' ? product.grams_per_piece_hint : null);
  const markdown = price < item.price_kes;
  if (item.kind === 'weight') {
    const grams = whole(i.money ? (i.money * item.qty) / price : i.grams ?? item.qty * (i.qty ?? 1), 'The weight');
    const line_kes = i.money ? whole(i.money, 'The amount') : Math.max(1, Math.round((grams * price) / item.qty));
    const units = product?.stock_unit === 'piece' ? Math.max(1, Math.round(grams / (product.grams_per_piece_hint ?? 150))) : grams;
    return { item, label: item.label, qty_items: 1, units, unit_price_kes: price, line_kes, grams, batch, markdown };
  }
  const n = whole(i.qty ?? 1, 'The number');
  return { item, label: item.label, qty_items: n, units: n * item.qty, unit_price_kes: price, line_kes: n * price, grams: null, batch, markdown };
}
export interface SaleInput {
  items: SaleItem[]; method: PayMethod | 'split'; split?: { cash: number; mpesa: number; credit: number };
  customer_id?: ID | null; busy?: boolean; note?: string | null; allowOverLimit?: boolean;
}
function sellLines(d0: FruitData, a: Actor, sale_id: ID, lines: PricedLine[]): FruitData {
  let d = d0;
  for (const l of lines) {
    const row: SaleLine = { ...base(a), sale_id, price_item_id: l.item.id, product_id: l.item.product_id, label: l.label, qty_items: l.qty_items, qty_units: l.units, unit_price_kes: l.unit_price_kes, line_kes: l.line_kes, markdown: l.markdown };
    d = add(d, 'sale_lines', row);
    const pid = l.item.product_id;
    if (!pid) continue;
    d = makeMissingCups(d, a, l.item, l.units);
    d = takeOut(d, a, fifo(d, pid, l.units, { prefer: l.batch?.id, grade: l.item.grade }), { product_id: pid, ref_type: 'sale', ref_id: sale_id, line_id: row.id }, (b) => (l.markdown && b?.id === l.batch?.id ? 'markdown_sale' : 'sale'));
  }
  return d;
}
export function recordSale(d0: FruitData, a: Actor, i: SaleInput): { data: FruitData; sale: Sale } {
  need(a, 'sell');
  if (!i.items.length) fail('empty', 'Add something to sell first.');
  const lines = i.items.map((x) => priceLine(d0, x));
  const total = sum(lines, (l) => l.line_kes);
  const pay = i.method === 'split' ? i.split ?? { cash: 0, mpesa: 0, credit: 0 } : { cash: i.method === 'cash' ? total : 0, mpesa: i.method === 'mpesa' ? total : 0, credit: i.method === 'credit' ? total : 0 };
  if (pay.cash + pay.mpesa + pay.credit !== total || Math.min(pay.cash, pay.mpesa, pay.credit) < 0) fail('split', `The parts must add up to ${kes(total)}.`);
  if (pay.credit > 0) {
    const c = i.customer_id ? find(d0, 'customers', i.customer_id, 'The customer') : fail('need_customer', 'A credit sale needs a customer.');
    const chk = creditCheck(balances(d0.credit_ledger).get(c.id) ?? 0, pay.credit, c.credit_limit_kes);
    if (!chk.ok && !i.allowOverLimit) fail('over_limit', `This takes ${c.name} ${kes(chk.over)} over their limit.`, chk.over);
  }
  const sale: Sale = {
    ...base(a), staff_id: a.id, customer_id: i.customer_id ?? null, order_id: null, amount_kes: total, method: i.method, cash_kes: pay.cash, mpesa_kes: pay.mpesa, credit_kes: pay.credit,
    mpesa_status: pay.mpesa > 0 ? 'pending' : 'none', mpesa_txn_id: null, status: 'complete', void_of: null, busy_batch: !!i.busy, note: i.note ?? null,
  };
  let d = add(d0, 'sales', sale);
  d = sellLines(d, a, sale.id, lines);
  if (pay.credit > 0) d = add(d, 'credit_ledger', ledgerRow(a, i.customer_id as ID, 'charge', pay.credit, { sale_id: sale.id }));
  if (pay.mpesa > 0) d = confirmWaiting(d, a, sale);
  return { data: d, sale: d.sales.find((s) => s.id === sale.id) as Sale };
}
/** An M-Pesa message that arrived before the sale was tapped confirms it straight away. */
function confirmWaiting(d: FruitData, a: Actor, sale: Sale): FruitData {
  const t = Date.parse(sale.created_at);
  const hit = d.mpesa_txns.find((x) => x.status === 'unmatched' && x.amount_kes === sale.mpesa_kes && Math.abs(Date.parse(x.tx_time) - t) <= 15 * 60_000);
  return hit ? applyMatch(d, a, hit.id, { type: 'sale', id: sale.id, confidence: 0.85, why: 'amount+time' }) : d;
}
export function voidSale(d0: FruitData, a: Actor, id: ID, reason: string): FruitData {
  const s = find(d0, 'sales', id, 'The sale');
  if (!liveSales(d0.sales).some((x) => x.id === id)) fail('already', 'This sale is already undone.');
  if (!canUndo(a.role, s.staff_id, a.id ?? '', s.created_at, Date.parse(now(a)))) fail('too_late', 'You can undo your own sale for two minutes. After that, ask the owner.');
  if (s.order_id && a.kind !== 'system') fail('order_sale', 'This sale belongs to an order. Cancel the order instead.');
  return undoSale(d0, a, s, reason);
}
function undoSale(d0: FruitData, a: Actor, s: Sale, reason: string): FruitData {
  let d = add(d0, 'sales', { ...s, ...base(a), staff_id: a.id, status: 'void', void_of: s.id, note: reason || null });
  // The sale's units go back to their batches, and any "short" adjustment is taken back with them.
  d = add(d, 'stock_moves', ...d0.stock_moves.filter((m) => m.ref_type === 'sale' && m.ref_id === s.id && m.batch_id).map((m) =>
    move(a, { product_id: m.product_id, batch_id: m.batch_id, kind: m.kind === 'count_adjust' ? 'count_adjust' : 'return', qty: -m.qty, ref_type: 'void', ref_id: s.id, line_id: m.line_id, reason: m.kind === 'count_adjust' ? 'short' : reason || null })));
  const charged = sum(d0.credit_ledger.filter((l) => l.sale_id === s.id), (l) => (l.type === 'payment' ? 0 : l.amount_kes));
  if (charged && s.customer_id) d = add(d, 'credit_ledger', ledgerRow(a, s.customer_id, 'adjustment', -charged, { sale_id: s.id, note: 'void' }));
  if (s.mpesa_txn_id) d = patch(d, 'mpesa_txns', s.mpesa_txn_id, { status: 'unmatched', matched_type: null, matched_id: null, confidence: null });
  return audit(d, a, 'void', 'sales', s.id, { reason, amount_kes: s.amount_kes });
}
export const lastSaleBy = (d: FruitData, staffId: ID | null): Sale | undefined => liveSales(d.sales).filter((s) => !s.order_id && (staffId === null || s.staff_id === staffId)).sort((x, y) => y.created_at.localeCompare(x.created_at))[0];

// ── Buying ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface BuyLineInput { product_id: ID; packs: number; pack: Pack; qty?: number | null; cost_kes?: number | null; ripeness?: Ripeness; grade?: string | null }
export interface PurchaseInput {
  supplier_id?: ID | null; market?: string; lines: BuyLineInput[]; transport_kes?: number; fees_kes?: number; method: PayMethod;
  /** Paid now, for a purchase on credit. From a seller: the cash that left the box for the fruit. */
  paid_kes?: number; from_box?: boolean; note?: string;
}
export function recordPurchase(d0: FruitData, a: Actor, i: PurchaseInput): { data: FruitData; purchase_id: ID } {
  need(a, 'buy');
  if (!i.lines.length) fail('empty', 'Add what you bought first.');
  const owner = a.role === 'owner';
  const priced = owner && i.lines.every((l) => (l.cost_kes ?? 0) > 0);
  const total = sum(i.lines, (l) => l.cost_kes ?? 0);
  if (i.method === 'credit' && !i.supplier_id) fail('need_supplier', 'Buying on credit needs a supplier.');
  const paid = i.method === 'credit' ? Math.min(total, Math.max(0, i.paid_kes ?? 0)) : total;
  const from_box = !!i.from_box && i.method !== 'mpesa';
  const took = Math.round(i.paid_kes ?? 0);
  if (!owner && from_box && took <= 0) fail('need_paid', 'How much cash did you take from the box for the fruit?');
  const day = businessDay(now(a), biz(d0).business_day_start);
  const p = {
    ...base(a), supplier_id: i.supplier_id ?? null, bought_at: now(a), market: i.market ?? '', transport_kes: Math.round(i.transport_kes ?? 0), fees_kes: Math.round(i.fees_kes ?? 0),
    paid_kes: owner ? paid : from_box ? took : 0, method: i.method, note: i.note ?? '', staff_id: a.id, priced, from_box, deleted_at: null,
  };
  let d = add(d0, 'purchases', p);
  const landed = landedCosts(i.lines.map((l) => ({ cost_kes: l.cost_kes ?? 0 })), p.transport_kes + p.fees_kes);
  i.lines.forEach((l, k) => {
    const pr = find(d0, 'products', l.product_id, 'The fruit');
    if (l.pack === 'piece' && pr.stock_unit === 'gram' && !l.qty) fail('need_count', `How many kilos of ${pr.name_en.toLowerCase()}?`);
    const packs = l.pack === 'piece' ? whole(l.qty ?? l.packs, 'The number') : whole(l.packs, 'The number of packs');
    const hint = l.pack === 'piece' ? 1 : lastPackSize(d0, pr.id, l.pack) ?? pr.pieces_per_crate_hint;
    const estimated = !l.qty && l.pack !== 'piece';
    const qty = l.qty ? whole(l.qty, 'The count') : l.pack === 'piece' ? packs : packs * (hint ?? fail('need_count', `How many ${pr.name_en.toLowerCase()} are in one ${l.pack}?`));
    const line = { ...base(a), purchase_id: p.id, product_id: pr.id, packs: l.pack === 'piece' && pr.stock_unit === 'gram' ? Math.max(1, Math.round(qty / 1000)) : packs, pack: l.pack, qty_received: qty, grade: l.grade ?? null, cost_kes: owner ? Math.round(l.cost_kes ?? 0) : 0, estimated };
    const batch: Batch = {
      ...base(a), product_id: pr.id, purchase_line_id: line.id, received_at: now(a), qty_in: qty, unit_cost_kes_milli: priced ? unitMilli(landed[k] as number, qty) : null,
      ...dates(pr, day, l.ripeness, l.grade ?? null), grade: l.grade ?? null, estimated, markdown_unit_kes_milli: null, status: 'fresh',
    };
    d = add(add(d, 'purchase_lines', line), 'batches', batch);
  });
  if (priced && i.method === 'credit') d = supplierCharge(d, a, i.supplier_id as ID, p.id, total, paid, from_box);
  return { data: d, purchase_id: p.id };
}
const supplierRow = (a: Actor, supplier_id: ID, type: SupplierRow['type'], amount_kes: number, x: Partial<SupplierRow> = {}): SupplierRow => ({ ...base(a), supplier_id, type, amount_kes, purchase_id: null, method: null, mpesa_txn_id: null, from_box: false, note: null, created_by: a.id, ...x });
function supplierCharge(d: FruitData, a: Actor, supplier: ID, purchase_id: ID, total: number, paid: number, from_box: boolean): FruitData {
  const rows = [supplierRow(a, supplier, 'purchase', total, { purchase_id })];
  if (paid > 0) rows.push(supplierRow(a, supplier, 'payment', paid, { purchase_id, method: 'cash', from_box }));
  return add(d, 'supplier_ledger', ...rows);
}
/** Units per pack the last time this fruit was counted in this pack, at the market or later. */
export function lastPackSize(d: FruitData, productId: ID, pack: Pack): number | null {
  for (const l of d.purchase_lines.filter((x) => x.product_id === productId && x.pack === pack && x.packs > 0).sort((x, y) => y.created_at.localeCompare(x.created_at))) {
    const b = d.batches.find((x) => x.purchase_line_id === l.id);
    if (b && !b.estimated) return Math.max(1, Math.round(received(d, b) / l.packs));
  }
  return null;
}
/** Re-share the cost of a purchase over what was really received. */
function recost(d0: FruitData, purchase_id: ID): FruitData {
  const p = d0.purchases.find((x) => x.id === purchase_id);
  if (!p?.priced) return d0;
  const lines = d0.purchase_lines.filter((l) => l.purchase_id === purchase_id);
  const landed = landedCosts(lines, p.transport_kes + p.fees_kes);
  return lines.reduce((d, l, k) => {
    const b = d.batches.find((x) => x.purchase_line_id === l.id);
    return b ? patch(d, 'batches', b.id, { unit_cost_kes_milli: unitMilli(landed[k] as number, received(d, b)) }) : d;
  }, d0);
}
/** The owner adds the prices of a purchase a seller recorded. */
export function pricePurchase(d0: FruitData, a: Actor, purchase_id: ID, costs: Record<ID, number>, x: { transport_kes?: number; fees_kes?: number; paid_kes?: number; method?: PayMethod } = {}): FruitData {
  need(a, 'see_costs');
  const p = find(d0, 'purchases', purchase_id, 'The purchase');
  if (p.priced) fail('already', 'This purchase already has its prices.');
  let d = d0;
  for (const l of d0.purchase_lines.filter((y) => y.purchase_id === p.id)) d = patch(d, 'purchase_lines', l.id, { cost_kes: whole(costs[l.id] ?? 0, 'The price') });
  const total = sum(d.purchase_lines.filter((y) => y.purchase_id === p.id), (l) => l.cost_kes);
  const method = x.method ?? p.method;
  // Cash a seller took from the box stays as they said it: that is what the cash check counted.
  const paid = method === 'credit' ? Math.min(total, x.paid_kes ?? 0) : p.from_box && p.paid_kes > 0 ? p.paid_kes : total;
  d = patch(d, 'purchases', p.id, { priced: true, paid_kes: paid, method, transport_kes: x.transport_kes ?? p.transport_kes, fees_kes: x.fees_kes ?? p.fees_kes });
  if (method === 'credit' && p.supplier_id) d = supplierCharge(d, a, p.supplier_id, p.id, total, paid, p.from_box);
  return audit(recost(d, p.id), a, 'price', 'purchases', p.id, { total });
}
/** A crate was counted: correct the estimate with a move and work out the cost per piece again. */
export function countReceived(d0: FruitData, a: Actor, batch_id: ID, counted: number): FruitData {
  need(a, 'count');
  const b = find(d0, 'batches', batch_id, 'The crate');
  const delta = whole(counted, 'The count') - received(d0, b);
  let d = delta ? add(d0, 'stock_moves', move(a, { product_id: b.product_id, batch_id: b.id, kind: 'count_adjust', qty: delta, reason: 'counted' })) : d0;
  d = patch(d, 'batches', b.id, { estimated: false });
  const line = d.purchase_lines.find((l) => l.id === b.purchase_line_id);
  return line ? recost(d, line.purchase_id) : d;
}
export function paySupplier(d: FruitData, a: Actor, supplier_id: ID, amount: number, method: PayMethod, x: { from_box?: boolean; note?: string } = {}): FruitData {
  need(a, 'suppliers');
  const s = find(d, 'suppliers', supplier_id, 'The supplier');
  const chk = paymentCheck(supplierBalances(d.supplier_ledger).get(s.id) ?? 0, amount);
  if (!chk.ok) fail(chk.reason, chk.reason === 'zero' ? 'Type an amount.' : `You owe ${s.name} ${kes(amount - (chk.over ?? 0))}, not more.`);
  return add(d, 'supplier_ledger', supplierRow(a, s.id, 'payment', Math.round(amount), { method, from_box: !!x.from_box, note: x.note ?? null }));
}

// ── Freshness, spoilage, cups, counts ──────────────────────────────────────────────────────────────────────────────
export const SPOIL_REASONS = ['imeoza', 'imepasuka', 'imeliwa', 'imeanguka'] as const;
export type SpoilReason = (typeof SPOIL_REASONS)[number];
export function recordSpoilage(d: FruitData, a: Actor, i: { product_id: ID; qty: number; reason: string; batch_id?: ID | null; photo?: string | null; kind?: 'spoil' | 'own_use' | 'give' }): { data: FruitData; lost_kes: number | null } {
  need(a, 'spoil');
  const p = find(d, 'products', i.product_id, 'The fruit');
  const qty = whole(i.qty, 'The number');
  const have = productOnHand(d, p.id);
  if (qty > have) fail('not_enough', `The book has ${showUnits(have, p.stock_unit)} ${named(p, have)} left, not ${showUnits(qty, p.stock_unit)}.`, have);
  const draws = fifo(d, p.id, qty, { prefer: i.batch_id });
  const known = draws.every((x) => x.batch?.unit_cost_kes_milli);
  const data = takeOut(d, a, draws, { product_id: p.id, reason: i.reason, photo_path: i.photo ?? null }, () => i.kind ?? 'spoil');
  return { data, lost_kes: known ? Math.round(sum(draws, (x) => (x.qty * (x.batch?.unit_cost_kes_milli ?? 0)) / 1000)) : null };
}
/** The new price per stock unit × 1000; null puts the normal price back. Below cost needs the owner to say so. */
export function markDown(d: FruitData, a: Actor, batch_id: ID, unit_milli: number | null, belowCostOk = false): FruitData {
  need(a, 'markdown');
  const b = find(d, 'batches', batch_id, 'The batch');
  if (unit_milli !== null) {
    if (!(unit_milli > 0)) fail('bad_number', 'Type a price.');
    if (unit_milli < (b.unit_cost_kes_milli ?? 0) && !belowCostOk) fail('below_cost', `This is below what it cost you (${unitPrice(b.unit_cost_kes_milli ?? 0, find(d, 'products', b.product_id, 'The fruit').stock_unit)}).`);
  }
  return audit(patch(d, 'batches', b.id, { markdown_unit_kes_milli: unit_milli === null ? null : Math.round(unit_milli) }), a, 'markdown', 'batches', b.id, { unit_milli });
}
/** Prepare cups or jugs: the recipe draws fruit from the oldest batches, and the cups become a batch to sell today. */
export function makeCups(d0: FruitData, a: Actor, price_item_id: ID, count: number): { data: FruitData; batch_id: ID } {
  need(a, 'cups');
  const item = find(d0, 'price_items', price_item_id, 'The cup');
  const n = whole(count, 'The number');
  const recipe = d0.recipes.find((r) => r.price_item_id === item.id) ?? fail('no_recipe', `${item.label} has no recipe yet. Add one in Settings.`);
  const product = find(d0, 'products', item.product_id, 'The cup');
  const day = businessDay(now(a), biz(d0).business_day_start);
  const b: Batch = { ...base(a), product_id: product.id, purchase_line_id: null, received_at: now(a), qty_in: n * item.qty, unit_cost_kes_milli: null, ...dates(product, day), grade: null, estimated: false, markdown_unit_kes_milli: null, status: 'fresh' };
  let d = add(d0, 'batches', b);
  let cost: number | null = 0;
  for (const l of recipe.lines) {
    const draws = fifo(d, l.product_id, Math.max(1, Math.round(l.qty * n)));
    for (const x of draws) cost = cost === null || !x.batch?.unit_cost_kes_milli ? null : cost + x.qty * x.batch.unit_cost_kes_milli;
    d = takeOut(d, a, draws, { product_id: l.product_id, ref_type: 'cups', ref_id: b.id }, () => 'to_cut');
  }
  return { data: cost === null ? d : patch(d, 'batches', b.id, { unit_cost_kes_milli: Math.round(cost / b.qty_in) }), batch_id: b.id };
}
/** Cups sold that nobody recorded as made: make the difference, so the fruit in them leaves the stock. */
function makeMissingCups(d: FruitData, a: Actor, item: PriceItem, units: number): FruitData {
  if (!item.product_id || !['cup', 'juice', 'platter'].includes(item.kind) || !d.recipes.some((r) => r.price_item_id === item.id)) return d;
  const missing = units - productOnHand(d, item.product_id);
  return missing > 0 ? makeCups(d, { ...a, role: 'owner' }, item.id, Math.ceil(missing / item.qty)).data : d;
}
export interface CountLine { product_id: ID; counted: number }
/** The stock check. What is missing leaves the oldest batches; what is extra is added to the newest. */
export function recordCount(d0: FruitData, a: Actor, lines: CountLine[], note = ''): { data: FruitData; count_id: ID; missing_units: number; missing_kes: number | null; extra: ID[] } {
  need(a, 'count');
  const c = base(a);
  let d = d0;
  let missing = 0;
  let value: number | null = 0;
  const extra: ID[] = [];
  const rows = lines.map((l) => {
    const p = find(d0, 'products', l.product_id, 'The fruit');
    const expected = productOnHand(d0, p.id);
    const counted = whole(l.counted, 'The count', 0);
    const gap = expected - counted;
    if (gap > 0) {
      const draws = fifo(d, p.id, gap);
      // Grams would drown the pieces: a missing kilo counts as one unit for each "piece" of 100 g.
      missing += p.stock_unit === 'gram' ? Math.round(gap / 100) : gap;
      for (const x of draws) value = value === null || !x.batch?.unit_cost_kes_milli ? null : value + (x.qty * x.batch.unit_cost_kes_milli) / 1000;
      d = takeOut(d, a, draws, { product_id: p.id, ref_type: 'count', ref_id: c.id, reason: 'missing' }, () => 'count_adjust');
    } else if (gap < 0) {
      extra.push(p.id);
      const b = openBatches(d, p.id).pop() ?? d.batches.filter((x) => x.product_id === p.id).sort((x, y) => x.received_at.localeCompare(y.received_at)).pop();
      if (b) d = add(d, 'stock_moves', move(a, { product_id: p.id, batch_id: b.id, kind: 'count_adjust', qty: -gap, ref_type: 'count', ref_id: c.id, reason: 'extra' }));
    }
    return { product_id: p.id, expected, counted };
  });
  const missing_kes = value === null ? null : Math.round(value);
  d = add(d, 'stock_counts', { ...c, staff_id: a.id, counted_at: now(a), lines: rows, missing_units: missing, missing_kes, note: note || null });
  return { data: d, count_id: c.id, missing_units: missing, missing_kes, extra };
}

// ── Closing the day ────────────────────────────────────────────────────────────────────────────────────────────────
/** A person may close more than once a day: each close checks what came in since the one before it. */
export interface CloseInput { opening_float: number; counted_cash: number; counts: CountLine[]; cups?: Array<{ product_id: ID; qty: number; as: 'spoil' | 'own_use' }>; note?: string }
export function closeDay(d0: FruitData, a: Actor, i: CloseInput): { data: FruitData; session_id: ID; variance: number; count_id: ID | null; missing_units: number; missing_kes: number | null } {
  need(a, 'close_own');
  const day = businessDay(now(a), biz(d0).business_day_start);
  let d = d0;
  for (const c of i.cups ?? []) if (c.qty > 0) d = recordSpoilage(d, a, { product_id: c.product_id, qty: c.qty, reason: 'unsold', kind: c.as }).data;
  const count = i.counts.length ? recordCount(d, a, i.counts, i.note) : null;
  if (count) d = count.data;
  const m = dayMoney(d, day, a.id);
  const earlier = d.cash_sessions.filter((s) => s.day === day && s.staff_id === a.id && s.status === 'closed');
  const expected = expectedNow(d, day, a.id, Math.round(i.opening_float));
  const s = {
    ...base(a), staff_id: a.id, day, opened_at: now(a), opening_float_kes: Math.round(i.opening_float), expected_cash_kes: expected, counted_cash_kes: Math.round(i.counted_cash),
    mpesa_kes: m.mpesa + m.mpesaPayments - sum(earlier, (s) => s.mpesa_kes), credit_kes: m.credit - sum(earlier, (s) => s.credit_kes), variance_kes: Math.round(i.counted_cash) - expected, status: 'closed' as const, closed_at: now(a), note: i.note ?? null,
  };
  return { data: add(d, 'cash_sessions', s), session_id: s.id, variance: s.variance_kes, count_id: count?.count_id ?? null, missing_units: count?.missing_units ?? 0, missing_kes: count ? count.missing_kes : 0 };
}

// ── Customers, debts, expenses ─────────────────────────────────────────────────────────────────────────────────────
const ledgerRow = (a: Actor, customer_id: ID, type: CreditRow['type'], amount_kes: number, x: Partial<CreditRow> = {}): CreditRow => ({ ...base(a), customer_id, type, amount_kes, sale_id: null, order_id: null, method: null, mpesa_txn_id: null, note: null, created_by: a.id, ...x });
export function addDebt(d: FruitData, a: Actor, customer_id: ID, amount: number, note = '', allowOverLimit = false): FruitData {
  need(a, 'debt_record');
  const c = find(d, 'customers', customer_id, 'The customer');
  const n = whole(amount, 'The amount');
  const chk = creditCheck(balances(d.credit_ledger).get(c.id) ?? 0, n, c.credit_limit_kes);
  if (!chk.ok && !allowOverLimit) fail('over_limit', `This takes ${c.name} ${kes(chk.over)} over their limit.`, chk.over);
  return add(d, 'credit_ledger', ledgerRow(a, c.id, 'charge', n, { note: note || null }));
}
export function recordPayment(d0: FruitData, a: Actor, customer_id: ID, amount: number, method: PayMethod, x: { mpesa_txn_id?: ID | null } = {}): FruitData {
  need(a, 'debt_pay');
  const c = find(d0, 'customers', customer_id, 'The customer');
  const n = Math.round(amount);
  const bal = balances(d0.credit_ledger).get(c.id) ?? 0;
  const chk = paymentCheck(bal, n);
  if (!chk.ok) fail(chk.reason, chk.reason === 'zero' ? 'Type an amount.' : bal > 0 ? `${c.name} owes ${kes(bal)}, not ${kes(n)}.` : `${c.name} owes nothing.`, bal);
  let d = add(d0, 'credit_ledger', ledgerRow(a, c.id, 'payment', n, { method, mpesa_txn_id: x.mpesa_txn_id ?? null }));
  // The orders this payment settles stop showing as unpaid.
  let left = bal - n === 0 ? Infinity : n;
  for (const o of unpaidOrders(d0).filter((y) => y.customer_id === c.id && (y.status === 'delivered' || y.status === 'collected'))) {
    if (o.total_kes > left) break;
    left -= o.total_kes;
    d = patch(d, 'orders', o.id, { payment_status: 'paid', method });
  }
  return d;
}
export function recordExpense(d: FruitData, a: Actor, i: { category: ExpenseCategory; amount_kes: number; description?: string; paid_from?: Expense['paid_from']; supplier_id?: ID | null }): FruitData {
  need(a, 'expenses');
  const day = businessDay(now(a), biz(d).business_day_start);
  return add(d, 'expenses', { ...base(a), category: i.category, amount_kes: whole(i.amount_kes, 'The amount'), description: i.description ?? '', supplier_id: i.supplier_id ?? null, paid_from: i.paid_from ?? 'cash_box', incurred_on: day, staff_id: a.id, deleted_at: null });
}
export const deleteExpense = (d: FruitData, a: Actor, id: ID): FruitData => { need(a, 'expenses'); return audit(patch(d, 'expenses', find(d, 'expenses', id, 'The expense').id, { deleted_at: now(a) }), a, 'delete', 'expenses', id); };

// ── Orders ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface OrderInput {
  customer_id: ID; items: Array<{ price_item_id?: ID | null; label?: string; qty: number; price_kes?: number; units?: OrderItem['units'] }>; scheduled_for: string; window: string; pickup: boolean;
  fee_kes?: number; address_text?: string; landmark?: string; placed_via: Order['placed_via']; note?: string; rider_id?: ID | null; pay?: 'pay_on_delivery' | 'on_credit' | 'unpaid';
}
/** Two phones without a network reach the same number, so each ends its codes with its own letter. */
export const nextOrderCode = (orders: Pick<Order, 'code'>[], letter = ''): string => `TM-${Math.max(1000, ...orders.map((o) => Number(o.code.replace(/\D/g, '')) || 0)) + 1}${letter}`;
/** A letter no order carries yet. I and O are left out: they read as 1 and 0.
 *  shortcut: two new phones can draw the same letter before either has seen the other's order (1 in 24); the server hands letters out once enrolment is built. */
export function phoneLetter(orders: Pick<Order, 'code'>[], random = Math.random): string {
  const all = [...'ABCDEFGHJKLMNPQRSTUVWXYZ'];
  const free = all.filter((l) => !orders.some((o) => o.code.endsWith(l)));
  const from = free.length ? free : all;
  return from[Math.floor(random() * from.length)] as string;
}
export function orderItems(d: FruitData, items: OrderInput['items']): OrderItem[] {
  return items.map((i) => {
    const pi = i.price_item_id ? find(d, 'price_items', i.price_item_id, 'That item') : null;
    const qty = whole(i.qty, 'The number');
    if (!pi) return { price_item_id: null, label: i.label || 'Fruit platter', qty, price_kes: whole(i.price_kes ?? 0, 'The price'), units: i.units ?? [] };
    const recipe = d.recipes.find((r) => r.price_item_id === pi.id);
    const p = d.products.find((x) => x.id === pi.product_id);
    const u = pi.kind === 'weight' && p?.stock_unit === 'piece' ? Math.max(1, Math.round(pi.qty / (p.grams_per_piece_hint ?? 150))) : pi.qty;
    // What the buying plan reserves: the fruit in the recipe, or the item's own units.
    const units = recipe ? recipe.lines.map((l) => ({ product_id: l.product_id, qty: l.qty })) : pi.product_id ? [{ product_id: pi.product_id, qty: u }] : [];
    return { price_item_id: pi.id, label: pi.label, qty, price_kes: pi.price_kes, units };
  });
}
export function createOrder(d: FruitData, a: Actor, i: OrderInput): { data: FruitData; order: Order } {
  if (a.kind !== 'system') need(a, 'orders');
  const c = find(d, 'customers', i.customer_id, 'The customer');
  if (!i.items.length) fail('empty', 'Add something to the order first.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.scheduled_for)) fail('bad_date', 'Choose the day.');
  const items = orderItems(d, i.items);
  const fee = i.pickup ? 0 : Math.max(0, Math.round(i.fee_kes ?? 0));
  const order: Order = {
    ...base(a), code: nextOrderCode(d.orders, a.letter), customer_id: c.id, items, total_kes: sum(items, (x) => x.qty * x.price_kes) + fee, fee_kes: fee, scheduled_for: i.scheduled_for, window: i.window, pickup: i.pickup,
    address_text: i.address_text ?? c.location_text, landmark: i.landmark ?? c.landmark, status: 'new', payment_status: i.pay ?? (i.pickup ? 'unpaid' : 'pay_on_delivery'), method: null, mpesa_txn_id: null,
    rider_id: i.rider_id ?? null, placed_via: i.placed_via, note: i.note ?? null, delivered_at: null,
  };
  return { data: add(add(d, 'orders', order), 'order_events', { ...base(a), order_id: order.id, status: 'new', at: now(a), by_staff_id: a.id, note: null }), order };
}
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  new: ['packed', 'on_the_way', 'delivered', 'collected', 'cancelled'], packed: ['on_the_way', 'delivered', 'collected', 'cancelled', 'new'], on_the_way: ['delivered', 'packed', 'cancelled'], delivered: [], collected: [], cancelled: [],
};
export const isUnpaid = (o: Order): boolean => o.payment_status !== 'paid' && o.status !== 'cancelled';
export const isOpen = (o: Order): boolean => !['delivered', 'collected', 'cancelled'].includes(o.status);
export const unpaidOrders = (d: FruitData): Order[] => d.orders.filter(isUnpaid).sort((x, y) => x.scheduled_for.localeCompare(y.scheduled_for) || x.code.localeCompare(y.code));
const orderAccess = (a: Actor, o: Order) => { if (a.role === 'delivery' && o.rider_id !== a.id) fail('not_allowed', 'This order is not on your list.'); else if (a.role !== 'delivery') need(a, 'orders'); };
export const orderSale = (d: FruitData, id: ID): Sale | undefined => liveSales(d.sales).find((s) => s.order_id === id);

export function setOrderStatus(d0: FruitData, a: Actor, id: ID, status: OrderStatus, note = ''): FruitData {
  const o = find(d0, 'orders', id, 'The order');
  orderAccess(a, o);
  if (o.status === status) return d0;
  if (!NEXT[o.status].includes(status)) fail('bad_step', `Order ${o.code} is already ${o.status.replace(/_/g, ' ')}.`);
  if (a.role === 'delivery' && !['on_the_way', 'delivered'].includes(status)) fail('not_allowed', 'Only the owner or a seller can do this.');
  const done = status === 'delivered' || status === 'collected';
  let d = patch(d0, 'orders', id, { status, delivered_at: done ? now(a) : o.delivered_at });
  d = add(d, 'order_events', { ...base(a), order_id: id, status, at: now(a), by_staff_id: a.id, note: note || null });
  const sale = orderSale(d, id);
  if (status === 'cancelled' || status === 'new') {
    if (sale) d = undoSale(d, { ...a, role: 'owner' }, sale, `order ${status}`);
    return audit(d, a, status === 'new' ? 'unpack' : 'cancel', 'orders', id);
  }
  // Packing takes the fruit off the shelf: that is when the sale is written.
  if (!sale) d = sellOrder(d, a, o);
  if (done && !d.credit_ledger.some((l) => l.order_id === id && l.type === 'charge')) d = add(d, 'credit_ledger', ledgerRow(a, o.customer_id, 'charge', o.total_kes, { order_id: id }));
  return d;
}
function sellOrder(d0: FruitData, a: Actor, o: Order): FruitData {
  const sale: Sale = {
    ...base(a), staff_id: a.id, customer_id: o.customer_id, order_id: o.id, amount_kes: o.total_kes, method: 'credit', cash_kes: 0, mpesa_kes: 0, credit_kes: o.total_kes,
    mpesa_status: 'none', mpesa_txn_id: null, status: 'complete', void_of: null, busy_batch: false, note: o.code,
  };
  let d = add(d0, 'sales', sale);
  for (const i of o.items) {
    const item = d.price_items.find((x) => x.id === i.price_item_id);
    const row: SaleLine = { ...base(a), sale_id: sale.id, price_item_id: i.price_item_id, product_id: item?.product_id ?? null, label: i.label, qty_items: i.qty, qty_units: item ? item.qty * i.qty : i.qty, unit_price_kes: i.price_kes, line_kes: i.price_kes * i.qty, markdown: false };
    d = add(d, 'sale_lines', row);
    const x = { ref_type: 'sale' as const, ref_id: sale.id, line_id: row.id };
    const made = item && item.product_id && d.recipes.some((r) => r.price_item_id === item.id);
    if (made) {
      d = makeMissingCups(d, a, item, item.qty * i.qty);
      d = takeOut(d, a, fifo(d, item.product_id as ID, item.qty * i.qty), { ...x, product_id: item.product_id as ID }, () => 'sale');
    } else for (const u of i.units) d = takeOut(d, a, fifo(d, u.product_id, u.qty * i.qty), { ...x, product_id: u.product_id }, () => 'sale');
  }
  if (o.fee_kes > 0) d = add(d, 'sale_lines', { ...base(a), sale_id: sale.id, price_item_id: null, product_id: null, label: 'Delivery', qty_items: 1, qty_units: 0, unit_price_kes: o.fee_kes, line_kes: o.fee_kes, markdown: false });
  return d;
}
export function payOrder(d: FruitData, a: Actor, id: ID, method: PayMethod, x: { mpesa_txn_id?: ID | null } = {}): FruitData {
  const o = find(d, 'orders', id, 'The order');
  orderAccess(a, o);
  if (o.payment_status === 'paid') fail('already', `Order ${o.code} is already paid.`);
  if (method === 'credit') return patch(d, 'orders', id, { payment_status: 'on_credit' });
  let n = patch(d, 'orders', id, { payment_status: 'paid', method, mpesa_txn_id: x.mpesa_txn_id ?? null });
  n = add(n, 'credit_ledger', ledgerRow(a, o.customer_id, 'payment', o.total_kes, { order_id: id, method, mpesa_txn_id: x.mpesa_txn_id ?? null }));
  return add(n, 'order_events', { ...base(a), order_id: id, status: 'paid', at: now(a), by_staff_id: a.id, note: method });
}
export const assignRider = (d: FruitData, a: Actor, id: ID, rider_id: ID | null): FruitData => { need(a, 'orders'); return patch(d, 'orders', find(d, 'orders', id, 'The order').id, { rider_id }); };

// ── M-Pesa ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function receiveMpesa(d0: FruitData, a: Actor, p: ParsedMpesa, source: 'c2b' | 'stk' | 'sms' | 'manual' = 'sms'): { data: FruitData; txn_id: ID; match: Match; flags: string[] } {
  const flags = suspiciousFlags(p, new Set(d0.mpesa_txns.map((t) => t.provider_tx_id)), new Date(now(a)));
  if (flags.includes('duplicate_code')) fail('duplicate_code', `${p.code} is already recorded.`);
  const id = uid();
  const d = add(d0, 'mpesa_txns', {
    id, created_at: now(a), provider_tx_id: p.code, source, kind: p.kind, phone: p.payerPhone ?? '', payer_name: p.payerName ?? '', amount_kes: p.amount, account_ref: p.account ?? null, tx_time: p.txTime,
    matched_type: null, matched_id: null, confidence: null, status: flags.length ? 'suspicious' : 'unmatched',
  });
  if (flags.length) return { data: d, txn_id: id, match: { type: 'none' }, flags };
  const match = suggest(d, id);
  return { data: match.type !== 'none' && match.confidence >= 0.85 ? applyMatch(d, a, id, match) : d, txn_id: id, match, flags };
}
export function suggest(d: FruitData, txn_id: ID): Match {
  const t = find(d, 'mpesa_txns', txn_id, 'The payment');
  return matchPayment({ amount: t.amount_kes, payerName: t.payer_name, payerPhone: t.phone, txTime: t.tx_time, account: t.account_ref ?? undefined }, { sales: d.sales, orders: d.orders, customers: d.customers, balances: balances(d.credit_ledger) });
}
export function applyMatch(d0: FruitData, a: Actor, txn_id: ID, m: Match): FruitData {
  if (m.type === 'none') return d0;
  const t = find(d0, 'mpesa_txns', txn_id, 'The payment');
  if (t.status === 'matched') fail('already', 'This payment is already matched.');
  const by: Actor = { ...a, role: 'owner' };
  let d = d0;
  if (m.type === 'sale') {
    const s = find(d, 'sales', m.id, 'The sale');
    d = patch(d, 'sales', s.id, { mpesa_status: 'confirmed', mpesa_txn_id: t.id });
  } else if (m.type === 'order') {
    const o = find(d, 'orders', m.id, 'The order');
    if (t.amount_kes < o.total_kes) fail('less', `${kes(t.amount_kes)} is less than the order (${kes(o.total_kes)}).`);
    d = payOrder(d, by, o.id, 'mpesa', { mpesa_txn_id: t.id });
    // Anything over the order's price goes to the customer's balance.
    if (t.amount_kes > o.total_kes) d = add(d, 'credit_ledger', ledgerRow(a, o.customer_id, 'payment', t.amount_kes - o.total_kes, { method: 'mpesa', mpesa_txn_id: t.id }));
  } else {
    const owed = balances(d.credit_ledger).get(m.id) ?? 0;
    if (owed > 0) d = recordPayment(d, by, m.id, Math.min(owed, t.amount_kes), 'mpesa', { mpesa_txn_id: t.id });
    if (t.amount_kes > owed) d = add(d, 'credit_ledger', ledgerRow(a, m.id, 'payment', t.amount_kes - Math.max(0, owed), { method: 'mpesa', mpesa_txn_id: t.id }));
  }
  return patch(d, 'mpesa_txns', t.id, { status: 'matched', matched_type: m.type, matched_id: m.id, confidence: m.confidence });
}
export const ignoreTxn = (d: FruitData, a: Actor, id: ID): FruitData => { need(a, 'reconcile'); return audit(patch(d, 'mpesa_txns', id, { status: 'ignored' }), a, 'ignore', 'mpesa_txns', id); };
/** M-Pesa sales nobody has confirmed after 15 minutes. */
export const pendingMpesa = (d: FruitData, at = Date.now()): Sale[] => liveSales(d.sales).filter((s) => s.mpesa_status === 'pending' && at - Date.parse(s.created_at) > 15 * 60_000);

// ── Messages ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function draftMessage(d: FruitData, a: Actor, m: { to_phone: string; body: string; purpose: FruitData['outbox'][number]['purpose']; customer_id?: ID | null; channel?: FruitData['outbox'][number]['channel'] }): FruitData {
  return add(d, 'outbox', { ...base(a), channel: m.channel ?? 'wa_link', to_phone: m.to_phone, body: m.body, purpose: m.purpose, status: 'draft', customer_id: m.customer_id ?? null, approved_by: null, sent_at: null, deleted_at: null });
}
export function setMessage(d: FruitData, a: Actor, id: ID, status: 'approved' | 'sent' | 'failed' | 'dropped'): FruitData {
  need(a, 'reminders');
  return patch(d, 'outbox', id, status === 'dropped' ? { deleted_at: now(a) } : { status, approved_by: a.id, sent_at: status === 'sent' ? now(a) : null });
}
export const notify = (d: FruitData, a: Actor, n: { kind: string; severity?: 'info' | 'warn' | 'alarm'; title: string; body: string; ref_type?: string; ref_id?: ID }): FruitData =>
  add(d, 'notifications', { ...base(a), kind: n.kind, severity: n.severity ?? 'info', title: n.title, body: n.body, ref_type: n.ref_type ?? null, ref_id: n.ref_id ?? null, read_at: null });

// ── Setup ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Add a row, or change the fields given when it has an id that exists. */
function save<T extends Table>(d: FruitData, a: Actor, t: T, row: Partial<Row<T>>, defaults: Omit<Row<T>, 'id' | 'created_at'>): { data: FruitData; id: ID } {
  if (row.id && (d[t] as Row<T>[]).some((r) => r.id === row.id)) return { data: patch(d, t, row.id, row), id: row.id };
  const full = { ...base(a), ...defaults, ...row } as Row<T>;
  return { data: add(d, t, full), id: full.id };
}
const needName = (s: string | undefined, what: string) => { if (s !== undefined && !s.trim()) fail('need_name', `${what} needs a name.`); };
export function saveProduct(d: FruitData, a: Actor, p: Partial<Product>) {
  need(a, 'settings'); needName(p.name_en, 'The fruit');
  const { data, id } = save(d, a, 'products', p, { key: null, name_sw: p.name_en ?? '', name_en: '', kind: 'fruit', stock_unit: 'piece' as StockUnit, ripen_days_min: 0, ripen_days_max: 2, life_days: 5, grades: ['A', 'B'], pieces_per_crate_hint: null, grams_per_piece_hint: null, photo: null, sort: d.products.length, active: true });
  return { data, id };
}
export function savePriceItem(d: FruitData, a: Actor, p: Partial<PriceItem>) {
  need(a, 'prices'); needName(p.label, 'The price');
  if (p.price_kes !== undefined) whole(p.price_kes, 'The price');
  const old = d.price_items.find((x) => x.id === p.id);
  const r = save(d, a, 'price_items', p, { product_id: null, label: '', qty: 1, price_kes: 0, kind: 'piece', grade: null, active: true, sort: d.price_items.length });
  return old && p.price_kes !== undefined && p.price_kes !== old.price_kes ? { ...r, data: audit(r.data, a, 'price', 'price_items', r.id, { from: old.price_kes, to: p.price_kes }) } : r;
}
export function saveRecipe(d: FruitData, a: Actor, price_item_id: ID, lines: Recipe['lines']): FruitData {
  need(a, 'settings');
  const old = d.recipes.find((r) => r.price_item_id === price_item_id);
  return save(d, a, 'recipes', { id: old?.id, price_item_id, lines: lines.filter((l) => l.qty > 0) }, { price_item_id, lines: [] }).data;
}
export function saveSupplier(d: FruitData, a: Actor, s: Partial<Supplier>) {
  need(a, 'suppliers'); needName(s.name, 'The supplier');
  return save(d, a, 'suppliers', s, { name: '', phone: '', kind: 'wholesaler', market: '', notes: '' });
}
export function saveCustomer(d: FruitData, a: Actor, c: Partial<Customer>) {
  if (a.kind !== 'system') need(a, 'customers');
  needName(c.name, 'The customer');
  if (a.role !== 'owner' && c.credit_limit_kes !== undefined && c.credit_limit_kes !== (d.customers.find((x) => x.id === c.id)?.credit_limit_kes ?? 0)) fail('not_allowed', 'Only the owner sets credit limits.');
  return save(d, a, 'customers', c, { name: '', nickname: '', phone: '', kind: 'regular', location_text: '', landmark: '', zone: '', credit_limit_kes: 0, notes: '' });
}
export function saveStaff(d: FruitData, a: Actor, s: Partial<Staff>) {
  need(a, 'staff_admin'); needName(s.name, 'This person');
  const old = d.staff.find((x) => x.id === s.id);
  if (old?.role === 'owner' && (s.active === false || (s.role && s.role !== 'owner')) && d.staff.filter((x) => x.role === 'owner' && x.active).length < 2) fail('last_owner', 'The business needs an owner.');
  const r = save(d, a, 'staff', s, { name: '', phone: '', role: 'seller', active: true, food_cert_expires_on: null, photo: null, permissions: {} });
  return { ...r, data: audit(r.data, a, old ? 'change' : 'add', 'staff', r.id, { role: s.role, active: s.active }) };
}
export function saveBusiness(d: FruitData, a: Actor, b: Partial<Business>): FruitData {
  need(a, 'settings'); needName(b.name, 'The business');
  return patch(d, 'businesses', biz(d).id, b);
}
export function markCompliance(d: FruitData, a: Actor, item_id: ID, done_on: string, note = '', proof: string | null = null): FruitData {
  need(a, 'compliance');
  const c = find(d, 'compliance_items', item_id, 'The licence');
  const n = patch(d, 'compliance_items', c.id, { last_done_on: done_on, next_due_on: nextDue(done_on, c.interval_days) });
  return add(n, 'compliance_events', { ...base(a), item_id: c.id, done_on, proof_path: proof, by_staff_id: a.id, note: note || null });
}
export function saveCompliance(d: FruitData, a: Actor, c: { id?: ID; kind: ComplianceKind; interval_days: number; next_due_on: string; subject_id?: ID | null; note?: string | null }) {
  need(a, 'compliance');
  return save(d, a, 'compliance_items', { ...c, subject_type: c.subject_id ? 'staff' : null }, { kind: c.kind, subject_type: null, subject_id: null, interval_days: 365, last_done_on: null, next_due_on: c.next_due_on, note: null });
}
export function markRead(d: FruitData, a: Actor): FruitData {
  return { ...d, notifications: d.notifications.map((n) => (n.read_at ? n : { ...n, read_at: now(a) })) };
}

/** What the assistant can take back for this person: the newest sale, spoilage, payment or expense. */
export function undoLast(d: FruitData, a: Actor): { data: FruitData; what: string } {
  const mine = <T extends { created_at: string }>(rows: T[], who: (r: T) => ID | null) => rows.filter((r) => a.role === 'owner' || who(r) === a.id).sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  const undone = new Set(d.stock_moves.filter((m) => m.ref_type === 'void').map((m) => m.ref_id));
  const sale = mine(liveSales(d.sales).filter((s) => !s.order_id), (s) => s.staff_id);
  const spoil = mine(d.stock_moves.filter((m) => m.kind === 'spoil' && !undone.has(m.id)), (m) => m.staff_id);
  const pay = mine(d.credit_ledger.filter((l) => l.type === 'payment' && !l.order_id && !l.mpesa_txn_id && !d.credit_ledger.some((y) => y.note === `undo ${l.id}`)), (l) => l.created_by);
  const exp = mine(d.expenses.filter((e) => !e.deleted_at), (e) => e.staff_id);
  const latest = [sale, spoil, pay, exp].filter((x): x is NonNullable<typeof x> => !!x).sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  if (!latest) return fail('nothing', 'There is nothing to undo.');
  if (!canUndo(a.role, a.id, a.id ?? '', latest.created_at, Date.parse(now(a)))) fail('too_late', 'You can undo your own work for two minutes. After that, ask the owner.');
  if (latest === sale) return { data: voidSale(d, a, sale.id, 'undo'), what: `the sale of ${kes(sale.amount_kes)}` };
  if (latest === spoil) {
    const p = d.products.find((x) => x.id === spoil.product_id);
    // One spoilage can come from several batches: take all of its moves back.
    const all = d.stock_moves.filter((m) => m.kind === 'spoil' && m.product_id === spoil.product_id && m.created_at === spoil.created_at && m.staff_id === spoil.staff_id);
    return {
      data: add(d, 'stock_moves', ...all.map((m) => move(a, { product_id: m.product_id, batch_id: m.batch_id, kind: 'return', qty: -m.qty, ref_type: 'void', ref_id: m.id, reason: 'undo' }))),
      what: `${showUnits(-sum(all, (m) => m.qty), p?.stock_unit ?? 'piece')} ${p ? named(p, 2) : ''} thrown away`,
    };
  }
  if (latest === pay) return { data: add(d, 'credit_ledger', ledgerRow(a, pay.customer_id, 'adjustment', pay.amount_kes, { note: `undo ${pay.id}` })), what: `the payment of ${kes(pay.amount_kes)}` };
  return { data: patch(d, 'expenses', (exp as Expense).id, { deleted_at: now(a) }), what: `the expense of ${kes((exp as Expense).amount_kes)}` };
}
/** The price that keeps the owner's target margin at the newest crate price (7.3). Advice only. */
export function priceAdvice(d: FruitData, item: PriceItem): number | null {
  const p = d.products.find((x) => x.id === item.product_id);
  const b = d.batches.filter((x) => x.product_id === item.product_id && x.unit_cost_kes_milli).sort((x, y) => y.received_at.localeCompare(x.received_at))[0];
  if (!p || !b?.unit_cost_kes_milli) return null;
  const u = item.kind === 'weight' && p.stock_unit === 'piece' ? item.qty / (p.grams_per_piece_hint ?? 150) : item.qty;
  return round5((u * b.unit_cost_kes_milli) / 1000 / (1 - biz(d).settings.target_margin_pct / 100));
}
export { can, onHand, orderMap };
