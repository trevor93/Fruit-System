// Every write, as a pure function: (data, actor, input) → new data. The screens, the offline assistant and the MCP
// server call the same functions, so a sale is a sale wherever it was made. Corrections are new rows, never edits.
import { businessDay, cap, startOf, kes, round5, sum, tidyPhone, uid, unitPrice, units as showUnits } from './money';
import { can, canUndo, canUser, type Action } from './permissions';
import { balances, creditCheck, paymentCheck, supplierBalances } from './ledger';
import { matchPayment, suspiciousFlags, type Match, type ParsedMpesa } from './mpesa';
import { amountOf, itemName, named } from './catalogue';
import { nextDue } from './compliance';
import { payerCustomer } from './loyalty';
import { isSound } from './calendar';
import { liveSales, orderMap, undoneRows } from './sales';
import { dates, fifo, landedCosts, onHand, openBatches, pieceGrams, priceFrom, productOnHand, received, unitMilli, unitsIn, type Draw, type Ripeness } from './stock';
import { dayMoney, expectedNow } from './cash';
import {
  biz, type Batch, type Business, type CalendarEvent, type ComplianceKind, type CreditRow, type Customer, type Expense, type ExpenseCategory, type FruitData, type ID, type Lang, type Order,
  type OrderItem, type OrderStatus, type Pack, type PayMethod, type PriceItem, type Product, type Recipe, type Role, type Sale, type SaleLine, type Staff,
  type StockMove, type StockUnit, type Supplier, type SupplierRow, type Table,
} from './types';

/** `letter`: the phone's own letter, which ends the order codes it gives. */
export interface Actor { id: ID | null; role: Role; kind: 'staff' | 'assistant' | 'system'; permissions?: Staff['permissions']; now?: string; letter?: string }
/** `message` is English; `sw` says the same in Kiswahili. Screens and the assistant show `wordsOf`. */
export class WriteError extends Error {
  constructor(public code: string, message: string, public sw: string, public extra?: number) { super(message); }
}
export const wordsOf = (e: unknown, lang: Lang): string => (e instanceof WriteError && lang === 'sw' ? e.sw : e instanceof Error ? e.message : String(e));
const fail = (code: string, message: string, sw: string, extra?: number): never => { throw new WriteError(code, message, sw, extra); };
/** What a message is about, in both languages. */
type Named = [en: string, sw: string];
const need = (a: Actor, action: Action) => {
  if (a.role !== 'owner' && !canUser({ role: a.role, permissions: a.permissions ?? {}, active: true }, action)) fail('not_allowed', 'Only the owner can do this.', 'Ni mmiliki tu anayeweza kufanya hivi.');
};
const now = (a: Actor) => a.now ?? new Date().toISOString();
const base = (a: Actor) => ({ id: uid(), created_at: now(a) });
type Row<T extends Table> = FruitData[T][number];
export const add = <T extends Table>(d: FruitData, t: T, ...rows: Row<T>[]): FruitData => (rows.length ? { ...d, [t]: [...(d[t] as Row<T>[]), ...rows] } : d);
export const patch = <T extends Table>(d: FruitData, t: T, id: ID, p: Partial<Row<T>>): FruitData => ({ ...d, [t]: (d[t] as Row<T>[]).map((r) => (r.id === id ? { ...r, ...p } : r)) });
const find = <T extends Table>(d: FruitData, t: T, id: ID | null | undefined, what: Named): Row<T> => (d[t] as Row<T>[]).find((r) => r.id === id) ?? fail('not_found', `${what[0]} was not found.`, `Sikupata ${what[1]}.`);
export const audit = (d: FruitData, a: Actor, action: string, entity: string, entity_id: ID | null, diff: unknown = null): FruitData =>
  add(d, 'audit_log', { ...base(a), actor_id: a.id, actor_kind: a.kind, action, entity, entity_id, diff });
/** Ten million shillings, or ten tonnes in grams: more than that is a slip of the finger. */
const MOST = 10_000_000;
const whole = (n: number, what: Named, min = 1): number => {
  if (!Number.isFinite(n) || Math.round(n) < min) return fail('bad_number', `${what[0]} must be ${min} or more.`, `${what[1]}: andika ${min} au zaidi.`);
  return n < MOST ? Math.round(n) : fail('too_big', `${what[0]} is too big. Check it.`, `${what[1]}: nambari ni kubwa mno. Iangalie.`);
};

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
  const item = find(d, 'price_items', i.price_item_id, ['That item', 'bidhaa hiyo']);
  const product = d.products.find((p) => p.id === item.product_id) ?? null;
  const batch = i.batch_id ? d.batches.find((b) => b.id === i.batch_id) ?? null : null;
  const price = priceFrom(item, batch, product);
  const markdown = price < item.price_kes;
  if (item.kind === 'weight') {
    const grams = whole(i.money ? (i.money * item.qty) / price : i.grams ?? item.qty * (i.qty ?? 1), ['The weight', 'Uzito']);
    const line_kes = i.money ? whole(i.money, ['The amount', 'Kiasi']) : Math.max(1, Math.round((grams * price) / item.qty));
    const units = product?.stock_unit === 'piece' ? Math.max(1, Math.round(grams / pieceGrams(product))) : grams;
    return { item, label: item.label, qty_items: 1, units, unit_price_kes: price, line_kes, grams, batch, markdown };
  }
  const n = whole(i.qty ?? 1, ['The number', 'Idadi']);
  return { item, label: item.label, qty_items: n, units: n * item.qty, unit_price_kes: price, line_kes: n * price, grams: null, batch, markdown };
}
export interface SaleInput {
  items: SaleItem[]; method: PayMethod | 'split'; split?: { cash: number; mpesa: number; credit: number };
  customer_id?: ID | null; busy?: boolean; note?: string | null; allowOverLimit?: boolean;
  /** The money really taken for all of it, when it was agreed at another price than the tiles. */
  total_kes?: number;
  /** The M-Pesa payment this sale is for. */
  mpesa_txn_id?: ID;
}
/** The agreed money shared over the lines by their own prices; the last line takes what rounding leaves. */
function agreed(lines: PricedLine[], total: number): PricedLine[] {
  const full = sum(lines, (l) => l.line_kes);
  let left = total;
  return full === total ? lines : lines.map((l, k) => {
    const line_kes = k === lines.length - 1 ? left : Math.round((l.line_kes * total) / full);
    left -= line_kes;
    return { ...l, line_kes, unit_price_kes: Math.round(l.grams === null ? line_kes / l.qty_items : (line_kes * l.item.qty) / l.grams) };
  });
}
function sellLines(d0: FruitData, a: Actor, sale_id: ID, lines: PricedLine[]): FruitData {
  let d = d0;
  for (const l of lines) {
    const row: SaleLine = { ...base(a), sale_id, price_item_id: l.item.id, product_id: l.item.product_id, label: l.label, qty_items: l.qty_items, qty_units: l.units, unit_price_kes: l.unit_price_kes, line_kes: l.line_kes, markdown: l.markdown, ...(l.grams === null ? {} : { grams: l.grams }) };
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
  if (!i.items.length) fail('empty', 'Add something to sell first.', 'Ongeza cha kuuza kwanza.');
  const priced = i.items.map((x) => priceLine(d0, x));
  const lines = i.total_kes === undefined ? priced : agreed(priced, whole(i.total_kes, ['The amount', 'Kiasi']));
  const total = sum(lines, (l) => l.line_kes);
  const pay = i.method === 'split' ? i.split ?? { cash: 0, mpesa: 0, credit: 0 } : { cash: i.method === 'cash' ? total : 0, mpesa: i.method === 'mpesa' ? total : 0, credit: i.method === 'credit' ? total : 0 };
  if (pay.cash + pay.mpesa + pay.credit !== total || Math.min(pay.cash, pay.mpesa, pay.credit) < 0) fail('split', `The parts must add up to ${kes(total)}.`, `Sehemu zote lazima zifike ${kes(total)}.`);
  if (pay.credit > 0) {
    if (a.kind !== 'system') need(a, 'debt_record');
    const c = i.customer_id ? find(d0, 'customers', i.customer_id, ['The customer', 'mteja huyo']) : fail('need_customer', 'A credit sale needs a customer.', 'Mauzo ya deni yanahitaji mteja.');
    const chk = creditCheck(balances(d0.credit_ledger).get(c.id) ?? 0, pay.credit, c.credit_limit_kes);
    if (!chk.ok && !i.allowOverLimit) fail('over_limit', `This takes ${c.name} ${kes(chk.over)} over their limit.`, `${c.name} atapita kikomo chake kwa ${kes(chk.over)}.`, chk.over);
  }
  const sale: Sale = {
    ...base(a), staff_id: a.id, customer_id: i.customer_id ?? null, order_id: null, amount_kes: total, method: i.method, cash_kes: pay.cash, mpesa_kes: pay.mpesa, credit_kes: pay.credit,
    mpesa_status: pay.mpesa > 0 ? 'pending' : 'none', mpesa_txn_id: null, status: 'complete', void_of: null, busy_batch: !!i.busy, note: i.note ?? null,
  };
  let d = add(d0, 'sales', sale);
  d = sellLines(d, a, sale.id, lines);
  if (pay.credit > 0) d = add(d, 'credit_ledger', ledgerRow(a, i.customer_id as ID, 'charge', pay.credit, { sale_id: sale.id }));
  if (pay.mpesa > 0) d = i.mpesa_txn_id ? applyMatch(d, a, i.mpesa_txn_id, { type: 'sale', id: sale.id, confidence: 1, why: 'said' }, false) : confirmWaiting(d, a, sale);
  return { data: d, sale: d.sales.find((s) => s.id === sale.id) as Sale };
}
/** An M-Pesa message that arrived before the sale was tapped confirms it straight away. */
function confirmWaiting(d: FruitData, a: Actor, sale: Sale): FruitData {
  const t = Date.parse(sale.created_at);
  const hit = d.mpesa_txns.find((x) => x.status === 'unmatched' && x.amount_kes === sale.mpesa_kes && Math.abs(Date.parse(x.tx_time) - t) <= 15 * 60_000);
  return hit ? applyMatch(d, a, hit.id, { type: 'sale', id: sale.id, confidence: 0.85, why: 'amount+time' }, false) : d;
}
export function voidSale(d0: FruitData, a: Actor, id: ID, reason: string): FruitData {
  const s = find(d0, 'sales', id, ['The sale', 'mauzo hayo']);
  if (!liveSales(d0.sales).some((x) => x.id === id)) fail('already', 'This sale is already undone.', 'Mauzo haya yameshafutwa.');
  if (!canUndo(a.role, s.staff_id, a.id ?? '', s.created_at, Date.parse(now(a)))) fail('too_late', 'You can undo your own sale for two minutes. After that, ask the owner.', 'Unaweza kufuta mauzo yako kwa dakika mbili. Baada ya hapo, mwombe mmiliki.');
  if (s.order_id && a.kind !== 'system') fail('order_sale', 'This sale belongs to an order. Cancel the order instead.', 'Mauzo haya ni ya oda. Ghairi oda badala yake.');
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
  // Cups the sale itself had to make (nobody had written them down) are unmade: the fruit in them goes back too.
  for (const b of d0.batches.filter((x) => !x.purchase_line_id && x.created_at === s.created_at && d0.sale_lines.some((l) => l.sale_id === s.id && l.product_id === x.product_id))) if (received(d, b) > 0 && onHand(d, b) === received(d, b)) d = undoCups(d, a, b);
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
  if (!i.lines.length) fail('empty', 'Add what you bought first.', 'Ongeza ulichonunua kwanza.');
  const owner = a.role === 'owner';
  const priced = owner && i.lines.every((l) => (l.cost_kes ?? 0) > 0);
  const total = sum(i.lines, (l) => l.cost_kes ?? 0);
  if (i.method === 'credit' && !i.supplier_id) fail('need_supplier', 'Buying on credit needs a supplier.', 'Kununua kwa deni kunahitaji msambazaji.');
  const paid = i.method === 'credit' ? Math.min(total, Math.max(0, i.paid_kes ?? 0)) : total;
  const from_box = !!i.from_box && i.method !== 'mpesa';
  const took = Math.round(i.paid_kes ?? 0);
  if (!owner && from_box && took <= 0) fail('need_paid', 'How much cash did you take from the box for the fruit?', 'Ulichukua pesa ngapi kwenye boksi kununua matunda?');
  const day = businessDay(now(a), biz(d0).business_day_start);
  const p = {
    ...base(a), supplier_id: i.supplier_id ?? null, bought_at: now(a), market: i.market ?? '', transport_kes: Math.round(i.transport_kes ?? 0), fees_kes: Math.round(i.fees_kes ?? 0),
    paid_kes: owner ? paid : from_box ? took : 0, method: i.method, note: i.note ?? '', staff_id: a.id, priced, from_box, deleted_at: null,
  };
  let d = add(d0, 'purchases', p);
  const landed = landedCosts(i.lines.map((l) => ({ cost_kes: l.cost_kes ?? 0 })), p.transport_kes + p.fees_kes);
  i.lines.forEach((l, k) => {
    const pr = find(d0, 'products', l.product_id, ['The fruit', 'tunda hilo']);
    if (l.pack === 'piece' && pr.stock_unit === 'gram' && !l.qty) fail('need_count', `How many kilos of ${pr.name_en.toLowerCase()}?`, `Kilo ngapi za ${pr.name_sw.toLowerCase()}?`);
    const packs = l.pack === 'piece' ? whole(l.qty ?? l.packs, ['The number', 'Idadi']) : whole(l.packs, ['The number of packs', 'Idadi ya vifurushi']);
    const hint = l.pack === 'piece' ? 1 : lastPackSize(d0, pr.id, l.pack) ?? pr.pieces_per_crate_hint;
    const estimated = !l.qty && l.pack !== 'piece';
    const qty = l.qty ? whole(l.qty, ['The count', 'Hesabu']) : l.pack === 'piece' ? packs : packs * (hint ?? fail('need_count', `How many ${named(pr, 2)} are in one ${l.pack}?`, `${pr.name_sw} ngapi kwa kila kifurushi?`));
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
    if (b && !b.estimated && received(d, b) > 0) return Math.max(1, Math.round(received(d, b) / l.packs));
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
  const p = find(d0, 'purchases', purchase_id, ['The purchase', 'ununuzi huo']);
  if (p.priced) fail('already', 'This purchase already has its prices.', 'Ununuzi huu tayari una bei zake.');
  let d = d0;
  for (const l of d0.purchase_lines.filter((y) => y.purchase_id === p.id)) d = patch(d, 'purchase_lines', l.id, { cost_kes: whole(costs[l.id] ?? 0, ['The price', 'Bei']) });
  const total = sum(d.purchase_lines.filter((y) => y.purchase_id === p.id), (l) => l.cost_kes);
  const method = x.method ?? p.method;
  // Cash a seller took from the box stays as they said it: that is what the cash check counted.
  const paid = method === 'credit' ? Math.min(total, x.paid_kes ?? 0) : p.from_box && p.paid_kes > 0 ? p.paid_kes : total;
  d = patch(d, 'purchases', p.id, { priced: true, paid_kes: paid, method, transport_kes: x.transport_kes ?? p.transport_kes, fees_kes: x.fees_kes ?? p.fees_kes });
  if (method === 'credit' && p.supplier_id) d = supplierCharge(d, a, p.supplier_id, p.id, total, paid, p.from_box);
  return audit(recost(d, p.id), a, 'price', 'purchases', p.id, { total, was: { priced: false, paid_kes: p.paid_kes, method: p.method, transport_kes: p.transport_kes, fees_kes: p.fees_kes } });
}
/** A crate was counted: correct the estimate with a move and work out the cost per piece again. */
export function countReceived(d0: FruitData, a: Actor, batch_id: ID, counted: number): FruitData {
  need(a, 'count');
  const b = find(d0, 'batches', batch_id, ['The crate', 'kreti hiyo']);
  const n = whole(counted, ['The count', 'Hesabu']);
  const used = received(d0, b) - onHand(d0, b);
  const p = find(d0, 'products', b.product_id, ['The fruit', 'tunda hilo']);
  if (n < used) fail('used', `${cap(amountOf(p, used, 'en'))} from this crate are already sold or used, so it held at least that many.`, `${cap(amountOf(p, used, 'sw'))} za kreti hii tayari zimeuzwa au kutumika, kwa hiyo ilikuwa na angalau hizo.`);
  const delta = n - received(d0, b);
  let d = add(d0, 'stock_moves', move(a, { product_id: b.product_id, batch_id: b.id, kind: 'count_adjust', qty: delta, reason: 'counted' }));
  d = patch(d, 'batches', b.id, { estimated: false });
  const line = d.purchase_lines.find((l) => l.id === b.purchase_line_id);
  return line ? recost(d, line.purchase_id) : d;
}
export function paySupplier(d: FruitData, a: Actor, supplier_id: ID, amount: number, method: PayMethod, x: { from_box?: boolean; note?: string } = {}): FruitData {
  need(a, 'suppliers');
  const s = find(d, 'suppliers', supplier_id, ['The supplier', 'msambazaji huyo']);
  const chk = paymentCheck(supplierBalances(d.supplier_ledger).get(s.id) ?? 0, amount);
  if (!chk.ok) fail(chk.reason, chk.reason === 'zero' ? 'Type an amount.' : `You owe ${s.name} ${kes(amount - (chk.over ?? 0))}, not more.`, chk.reason === 'zero' ? 'Andika kiasi.' : `${s.name} anakudai ${kes(amount - (chk.over ?? 0))}, si zaidi.`);
  return add(d, 'supplier_ledger', supplierRow(a, s.id, 'payment', Math.round(amount), { method, from_box: !!x.from_box, note: x.note ?? null }));
}

// ── Freshness, spoilage, cups, counts ──────────────────────────────────────────────────────────────────────────────
export const SPOIL_REASONS = ['imeoza', 'imepasuka', 'imeliwa', 'imeanguka'] as const;
export type SpoilReason = (typeof SPOIL_REASONS)[number];
export function recordSpoilage(d: FruitData, a: Actor, i: { product_id: ID; qty: number; reason: string; batch_id?: ID | null; photo?: string | null; kind?: 'spoil' | 'own_use' | 'give' }): { data: FruitData; lost_kes: number | null } {
  need(a, 'spoil');
  const p = find(d, 'products', i.product_id, ['The fruit', 'tunda hilo']);
  const qty = whole(i.qty, ['The number', 'Idadi']);
  const have = productOnHand(d, p.id);
  if (qty > have) fail('not_enough', `The book has ${amountOf(p, have, 'en')} left, not ${showUnits(qty, p.stock_unit)}.`, `Kitabu kina ${amountOf(p, have, 'sw')}, si ${showUnits(qty, p.stock_unit)}.`, have);
  const draws = fifo(d, p.id, qty, { prefer: i.batch_id });
  const known = draws.every((x) => x.batch?.unit_cost_kes_milli);
  const data = takeOut(d, a, draws, { product_id: p.id, reason: i.reason, photo_path: i.photo ?? null }, () => i.kind ?? 'spoil');
  return { data, lost_kes: known ? Math.round(sum(draws, (x) => (x.qty * (x.batch?.unit_cost_kes_milli ?? 0)) / 1000)) : null };
}
/** The new price per stock unit × 1000; null puts the normal price back. Below cost needs the owner to say so. */
export function markDown(d: FruitData, a: Actor, batch_id: ID, unit_milli: number | null, belowCostOk = false): FruitData {
  need(a, 'markdown');
  const b = find(d, 'batches', batch_id, ['The batch', 'kreti hiyo']);
  // Prices end in 0 or 5: a small cut on a cheap fruit can come out the same, and then nothing on the till changes.
  const p = d.products.find((x) => x.id === b.product_id) ?? null;
  const tiles = d.price_items.filter((i) => i.active && i.product_id === b.product_id && (!i.grade || i.grade === b.grade));
  if (unit_milli !== null && tiles.length && !tiles.some((i) => priceFrom(i, { ...b, markdown_unit_kes_milli: unit_milli }, p) < i.price_kes)) fail('not_lower', 'That is not lower than the price now.', 'Hiyo si chini ya bei ya sasa.');
  const unit = d.products.find((p) => p.id === b.product_id)?.stock_unit ?? 'piece';
  if (unit_milli !== null) {
    if (!(unit_milli > 0)) fail('bad_number', 'Type a price.', 'Andika bei.');
    if (unit_milli < (b.unit_cost_kes_milli ?? 0) && !belowCostOk) fail('below_cost', `This is below what it cost you (${unitPrice(b.unit_cost_kes_milli ?? 0, unit)}).`, `Hii ni chini ya gharama yako (${unitPrice(b.unit_cost_kes_milli ?? 0, unit, true)}).`);
  }
  return audit(patch(d, 'batches', b.id, { markdown_unit_kes_milli: unit_milli === null ? null : Math.round(unit_milli) }), a, 'markdown', 'batches', b.id, { unit_milli, was: { markdown_unit_kes_milli: b.markdown_unit_kes_milli } });
}
/** What goes into a cup, or nothing when its recipe was never written. */
const recipeOf = (d: FruitData, price_item_id: ID | null) => d.recipes.find((r) => r.price_item_id === price_item_id && r.lines.length > 0);
/** The whole fruit that `n` more cups take from the stock. One watermelon makes many cups, so it leaves with the first
 *  of them and not again until it is finished: what today's cups already took counts. */
export function cupFruit(d: FruitData, item: PriceItem, n: number, day: string): Array<{ product_id: ID; qty: number }> {
  const start = biz(d).business_day_start;
  const today = d.batches.filter((b) => b.product_id === item.product_id && !b.purchase_line_id && businessDay(b.created_at, start) === day);
  const ids = new Set(today.map((b) => b.id));
  const made = sum(today, (b) => received(d, b)) / item.qty;
  const taken = d.stock_moves.filter((m) => m.ref_type === 'cups' && m.kind === 'to_cut' && ids.has(m.ref_id ?? ''));
  return (recipeOf(d, item.id)?.lines ?? []).map((l) => ({
    product_id: l.product_id, qty: Math.max(0, Math.ceil(l.qty * (made + n) - 1e-9) + sum(taken.filter((m) => m.product_id === l.product_id), (m) => m.qty)),
  }));
}
/** Prepare cups or jugs: the recipe draws fruit from the oldest batches, and the cups become a batch to sell today. */
export function makeCups(d0: FruitData, a: Actor, price_item_id: ID, count: number): { data: FruitData; batch_id: ID } {
  need(a, 'cups');
  const item = find(d0, 'price_items', price_item_id, ['The cup', 'kikombe hicho']);
  const n = whole(count, ['The number', 'Idadi']);
  const recipe = recipeOf(d0, item.id) ?? fail('no_recipe', `${itemName(d0, item, 'en')} has no recipe yet. Add one in Settings.`, `${itemName(d0, item, 'sw')}: mapishi hayajaandikwa. Yaongeze kwenye Mipangilio.`);
  const product = find(d0, 'products', item.product_id, ['The cup', 'kikombe hicho']);
  const day = businessDay(now(a), biz(d0).business_day_start);
  const b: Batch = { ...base(a), product_id: product.id, purchase_line_id: null, received_at: now(a), qty_in: n * item.qty, unit_cost_kes_milli: null, ...dates(product, day), grade: null, estimated: false, markdown_unit_kes_milli: null, status: 'fresh' };
  let d = add(d0, 'batches', b);
  // A cup costs its share of the fruit, not the whole watermelon it was cut from.
  let cost: number | null = 0;
  for (const l of recipe.lines) {
    const from = fifo(d0, l.product_id, Math.max(1, Math.ceil(l.qty * n - 1e-9)));
    if (from.some((x) => !x.batch?.unit_cost_kes_milli)) cost = null;
    if (cost !== null) cost += (l.qty * n * sum(from, (x) => x.qty * (x.batch?.unit_cost_kes_milli ?? 0))) / sum(from, (x) => x.qty);
  }
  const cut = cupFruit(d0, item, n, day).filter((l) => l.qty);
  // Cut from fruit opened for an earlier cup: no fruit moves, so this says who made them.
  if (!cut.length) d = audit(d, a, 'cups', 'batches', b.id);
  for (const l of cut) d = takeOut(d, a, fifo(d, l.product_id, l.qty), { product_id: l.product_id, ref_type: 'cups', ref_id: b.id }, () => 'to_cut');
  return { data: cost === null ? d : patch(d, 'batches', b.id, { unit_cost_kes_milli: Math.round(cost / b.qty_in) }), batch_id: b.id };
}
/** Cups sold that nobody recorded as made: make the difference, so the fruit in them leaves the stock. */
function makeMissingCups(d: FruitData, a: Actor, item: PriceItem, units: number): FruitData {
  if (!item.product_id || !['cup', 'juice', 'platter'].includes(item.kind) || !recipeOf(d, item.id)) return d;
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
    const p = find(d0, 'products', l.product_id, ['The fruit', 'tunda hilo']);
    const expected = productOnHand(d0, p.id);
    const counted = whole(l.counted, ['The count', 'Hesabu'], 0);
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
  const c = find(d, 'customers', customer_id, ['The customer', 'mteja huyo']);
  const n = whole(amount, ['The amount', 'Kiasi']);
  const chk = creditCheck(balances(d.credit_ledger).get(c.id) ?? 0, n, c.credit_limit_kes);
  if (!chk.ok && !allowOverLimit) fail('over_limit', `This takes ${c.name} ${kes(chk.over)} over their limit.`, `${c.name} atapita kikomo chake kwa ${kes(chk.over)}.`, chk.over);
  return add(d, 'credit_ledger', ledgerRow(a, c.id, 'charge', n, { note: note || null }));
}
export function recordPayment(d0: FruitData, a: Actor, customer_id: ID, amount: number, method: PayMethod, x: { mpesa_txn_id?: ID | null } = {}): FruitData {
  need(a, 'debt_pay');
  const c = find(d0, 'customers', customer_id, ['The customer', 'mteja huyo']);
  const n = Math.round(amount);
  const bal = balances(d0.credit_ledger).get(c.id) ?? 0;
  const chk = paymentCheck(bal, n);
  if (!chk.ok) fail(chk.reason, chk.reason === 'zero' ? 'Type an amount.' : bal > 0 ? `${c.name} owes ${kes(bal)}, not ${kes(n)}.` : `${c.name} owes nothing.`, chk.reason === 'zero' ? 'Andika kiasi.' : bal > 0 ? `${c.name} anadaiwa ${kes(bal)}, si ${kes(n)}.` : `${c.name} hadaiwi chochote.`, bal);
  let d = add(d0, 'credit_ledger', ledgerRow(a, c.id, 'payment', n, { method, mpesa_txn_id: x.mpesa_txn_id ?? null }));
  // The orders this payment settles stop showing as unpaid.
  let left = bal - n === 0 ? Infinity : n;
  for (const o of unpaidOrders(d0).filter((y) => y.customer_id === c.id && (y.status === 'delivered' || y.status === 'collected'))) {
    if (o.total_kes > left) break;
    left -= o.total_kes;
    d = add(patch(d, 'orders', o.id, { payment_status: 'paid', method }), 'order_events', { ...base(a), order_id: o.id, status: 'paid', at: now(a), by_staff_id: a.id, note: 'debt' });
  }
  return d;
}
export function recordExpense(d: FruitData, a: Actor, i: { category: ExpenseCategory; amount_kes: number; description?: string; paid_from?: Expense['paid_from']; supplier_id?: ID | null }): FruitData {
  need(a, 'expenses');
  const day = businessDay(now(a), biz(d).business_day_start);
  return add(d, 'expenses', { ...base(a), category: i.category, amount_kes: whole(i.amount_kes, ['The amount', 'Kiasi']), description: i.description ?? '', supplier_id: i.supplier_id ?? null, paid_from: i.paid_from ?? 'cash_box', incurred_on: day, staff_id: a.id, deleted_at: null });
}
export const deleteExpense = (d: FruitData, a: Actor, id: ID): FruitData => { need(a, 'expenses'); return audit(patch(d, 'expenses', find(d, 'expenses', id, ['The expense', 'matumizi hayo']).id, { deleted_at: now(a) }), a, 'delete', 'expenses', id, { was: { deleted_at: null } }); };

// ── Orders ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface OrderInput {
  customer_id: ID; items: Array<{ price_item_id?: ID | null; label?: string; qty: number; price_kes?: number; units?: OrderItem['units']; /** For a weight item, in place of whole kilos. */ grams?: number; money?: number }>; scheduled_for: string; window: string; pickup: boolean;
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
    const pi = i.price_item_id ? find(d, 'price_items', i.price_item_id, ['That item', 'bidhaa hiyo']) : null;
    const qty = whole(i.qty, ['The number', 'Idadi']);
    if (!pi) return { price_item_id: null, label: i.label || 'Fruit platter', qty, price_kes: whole(i.price_kes ?? 0, ['The price', 'Bei']), units: i.units ?? [] };
    const recipe = recipeOf(d, pi.id);
    const p = d.products.find((x) => x.id === pi.product_id);
    if (pi.kind === 'weight') {
      // Whole kilos stay a number of kilos; any other weight is one line with its own price.
      const kilos = (i.grams ?? qty * pi.qty) / pi.qty;
      const own = i.money || kilos % 1 !== 0;
      const l = priceLine(d, { price_item_id: pi.id, ...(i.money ? { money: i.money } : own ? { grams: i.grams } : { qty: 1 }) });
      return { price_item_id: pi.id, label: pi.label, qty: own ? 1 : kilos, price_kes: l.line_kes, units: p ? [{ product_id: p.id, qty: l.units }] : [], ...(own ? { grams: l.grams } : {}) };
    }
    // What the buying plan reserves: the fruit in the recipe, or the item's own units.
    const units = recipe ? recipe.lines.map((l) => ({ product_id: l.product_id, qty: l.qty })) : pi.product_id ? [{ product_id: pi.product_id, qty: pi.qty }] : [];
    return { price_item_id: pi.id, label: pi.label, qty, price_kes: pi.price_kes, units };
  });
}
export function createOrder(d: FruitData, a: Actor, i: OrderInput): { data: FruitData; order: Order } {
  if (a.kind !== 'system') need(a, 'orders');
  const c = find(d, 'customers', i.customer_id, ['The customer', 'mteja huyo']);
  if (!i.items.length) fail('empty', 'Add something to the order first.', 'Ongeza kitu kwenye oda kwanza.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.scheduled_for)) fail('bad_date', 'Choose the day.', 'Chagua siku.');
  if (i.scheduled_for < businessDay(now(a), biz(d).business_day_start)) fail('bad_date', 'That day has passed. Choose today or a later day.', 'Siku hiyo imepita. Chagua leo au siku ya baadaye.');
  const items = orderItems(d, i.items);
  const fee = i.pickup ? 0 : Math.max(0, Math.round(i.fee_kes ?? 0));
  const order: Order = {
    ...base(a), code: nextOrderCode(d.orders, a.letter), customer_id: c.id, items, total_kes: sum(items, (x) => x.qty * x.price_kes) + fee, fee_kes: fee, scheduled_for: i.scheduled_for, window: i.window, pickup: i.pickup,
    address_text: i.address_text ?? c.location_text, landmark: i.landmark ?? c.landmark, status: 'new', payment_status: i.pay ?? (i.pickup ? 'unpaid' : 'pay_on_delivery'), method: null, mpesa_txn_id: null,
    rider_id: i.rider_id ?? null, placed_via: i.placed_via, note: i.note ?? null, delivered_at: null,
  };
  return { data: add(add(d, 'orders', order), 'order_events', { ...base(a), order_id: order.id, status: 'new', at: now(a), by_staff_id: a.id, note: null }), order };
}
export const STATUS_NAMES: Record<OrderStatus, Named> = {
  new: ['new', 'ni mpya'], packed: ['packed', 'imepakiwa'], on_the_way: ['on the way', 'iko njiani'], delivered: ['delivered', 'imefika'], collected: ['collected', 'imechukuliwa'], cancelled: ['cancelled', 'imeghairiwa'],
};
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  new: ['packed', 'on_the_way', 'delivered', 'collected', 'cancelled'], packed: ['on_the_way', 'delivered', 'collected', 'cancelled', 'new'], on_the_way: ['delivered', 'packed', 'cancelled'], delivered: [], collected: [], cancelled: [],
};
export const isUnpaid = (o: Order): boolean => o.payment_status !== 'paid' && o.status !== 'cancelled';
export const isOpen = (o: Order): boolean => !['delivered', 'collected', 'cancelled'].includes(o.status);
export const unpaidOrders = (d: FruitData): Order[] => d.orders.filter(isUnpaid).sort((x, y) => x.scheduled_for.localeCompare(y.scheduled_for) || x.code.localeCompare(y.code));
/** Everyone's orders, or only the ones they deliver. */
export const allOrders = (a: Pick<Actor, 'role' | 'permissions'>): boolean => canUser({ role: a.role, permissions: a.permissions ?? {}, active: true }, 'orders');
const orderAccess = (a: Actor, o: Order) => { if (allOrders(a)) return; need(a, 'orders_own'); if (o.rider_id !== a.id) fail('not_allowed', 'This order is not on your list.', 'Oda hii haipo kwenye orodha yako.'); };
export const orderSale = (d: FruitData, id: ID): Sale | undefined => liveSales(d.sales).find((s) => s.order_id === id);

export function setOrderStatus(d0: FruitData, a: Actor, id: ID, status: OrderStatus, note = ''): FruitData {
  const o = find(d0, 'orders', id, ['The order', 'oda hiyo']);
  orderAccess(a, o);
  if (o.status === status) return d0;
  if (!NEXT[o.status].includes(status)) fail('bad_step', `Order ${o.code} is already ${STATUS_NAMES[o.status][0]}.`, `Oda ${o.code} tayari ${STATUS_NAMES[o.status][1]}.`);
  if (!allOrders(a) && !['packed', 'on_the_way', 'delivered'].includes(status)) fail('not_allowed', 'Only the owner or a seller can do this.', 'Ni mmiliki au muuzaji tu anayeweza kufanya hivi.');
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
  const gone = undoneRows(d.credit_ledger);
  if (done && !d.credit_ledger.some((l) => l.order_id === id && l.type === 'charge' && !gone.has(l.id))) d = add(d, 'credit_ledger', ledgerRow(a, o.customer_id, 'charge', o.total_kes, { order_id: id }));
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
    const made = item && item.product_id && recipeOf(d, item.id);
    const row: SaleLine = {
      ...base(a), sale_id: sale.id, price_item_id: i.price_item_id, product_id: item?.product_id ?? null, label: i.label, qty_items: i.qty, qty_units: (made ? item.qty : item ? i.units[0]?.qty ?? item.qty : 1) * i.qty,
      unit_price_kes: i.price_kes, line_kes: i.price_kes * i.qty, markdown: false, ...(item?.kind === 'weight' ? { grams: (i.grams ?? item.qty) * i.qty } : {}),
    };
    d = add(d, 'sale_lines', row);
    const x = { ref_type: 'sale' as const, ref_id: sale.id, line_id: row.id };
    if (made) {
      d = makeMissingCups(d, a, item, item.qty * i.qty);
      d = takeOut(d, a, fifo(d, item.product_id as ID, item.qty * i.qty), { ...x, product_id: item.product_id as ID }, () => 'sale');
    } else for (const u of i.units) d = takeOut(d, a, fifo(d, u.product_id, u.qty * i.qty), { ...x, product_id: u.product_id }, () => 'sale');
  }
  if (o.fee_kes > 0) d = add(d, 'sale_lines', { ...base(a), sale_id: sale.id, price_item_id: null, product_id: null, label: 'Delivery', qty_items: 1, qty_units: 0, unit_price_kes: o.fee_kes, line_kes: o.fee_kes, markdown: false });
  return d;
}
export function payOrder(d: FruitData, a: Actor, id: ID, method: PayMethod, x: { mpesa_txn_id?: ID | null } = {}): FruitData {
  const o = find(d, 'orders', id, ['The order', 'oda hiyo']);
  orderAccess(a, o);
  if (o.payment_status === 'paid') fail('already', `Order ${o.code} is already paid.`, `Oda ${o.code} imeshalipwa.`);
  if (method === 'credit') return patch(d, 'orders', id, { payment_status: 'on_credit' });
  let n = patch(d, 'orders', id, { payment_status: 'paid', method, mpesa_txn_id: x.mpesa_txn_id ?? null });
  n = add(n, 'credit_ledger', ledgerRow(a, o.customer_id, 'payment', o.total_kes, { order_id: id, method, mpesa_txn_id: x.mpesa_txn_id ?? null }));
  return add(n, 'order_events', { ...base(a), order_id: id, status: 'paid', at: now(a), by_staff_id: a.id, note: method });
}
export const assignRider = (d: FruitData, a: Actor, id: ID, rider_id: ID | null): FruitData => { need(a, 'assign'); return patch(d, 'orders', find(d, 'orders', id, ['The order', 'oda hiyo']).id, { rider_id }); };

// ── M-Pesa ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function receiveMpesa(d0: FruitData, a: Actor, p: ParsedMpesa, source: 'c2b' | 'stk' | 'sms' | 'manual' = 'sms'): { data: FruitData; txn_id: ID; match: Match; flags: string[] } {
  const flags = suspiciousFlags(p, new Set(d0.mpesa_txns.map((t) => t.provider_tx_id)), new Date(now(a)));
  if (flags.includes('duplicate_code')) fail('duplicate_code', `${p.code} is already recorded.`, `${p.code} imeshaandikwa.`);
  const id = uid();
  const d = add(d0, 'mpesa_txns', {
    id, created_at: now(a), provider_tx_id: p.code, source, kind: p.kind, phone: p.payerPhone ?? '', payer_name: p.payerName ?? '', amount_kes: p.amount, account_ref: p.account ?? null, tx_time: p.txTime,
    matched_type: null, matched_id: null, confidence: null, status: flags.length ? 'suspicious' : 'unmatched',
  });
  if (flags.length) return { data: d, txn_id: id, match: { type: 'none' }, flags };
  const match = suggest(d, id);
  return { data: match.type !== 'none' && match.confidence >= 0.85 ? applyMatch(d, a, id, match, false) : d, txn_id: id, match, flags };
}
export function suggest(d: FruitData, txn_id: ID): Match {
  const t = find(d, 'mpesa_txns', txn_id, ['The payment', 'malipo hayo']);
  return matchPayment({ amount: t.amount_kes, payerName: t.payer_name, payerPhone: t.phone, txTime: t.tx_time, account: t.account_ref ?? undefined }, { sales: d.sales, orders: d.orders, customers: d.customers, balances: balances(d.credit_ledger) });
}
/** `person`: somebody chose this match, so it is written down and can be taken back. */
export function applyMatch(d0: FruitData, a: Actor, txn_id: ID, m: Match, person = true): FruitData {
  if (m.type === 'none') return d0;
  const t = find(d0, 'mpesa_txns', txn_id, ['The payment', 'malipo hayo']);
  if (t.status === 'matched') fail('already', 'This payment is already matched.', 'Malipo haya yameshalinganishwa.');
  const by: Actor = { ...a, role: 'owner' };
  let d = d0;
  if (m.type === 'sale') {
    const s = find(d, 'sales', m.id, ['The sale', 'mauzo hayo']);
    d = patch(d, 'sales', s.id, { mpesa_status: 'confirmed', mpesa_txn_id: t.id });
  } else if (m.type === 'order') {
    const o = find(d, 'orders', m.id, ['The order', 'oda hiyo']);
    if (t.amount_kes < o.total_kes) fail('less', `${kes(t.amount_kes)} is less than the order (${kes(o.total_kes)}).`, `${kes(t.amount_kes)} ni chini ya bei ya oda (${kes(o.total_kes)}).`);
    d = payOrder(d, by, o.id, 'mpesa', { mpesa_txn_id: t.id });
    // Anything over the order's price goes to the customer's balance.
    if (t.amount_kes > o.total_kes) d = add(d, 'credit_ledger', ledgerRow(a, o.customer_id, 'payment', t.amount_kes - o.total_kes, { method: 'mpesa', mpesa_txn_id: t.id }));
  } else {
    const owed = balances(d.credit_ledger).get(m.id) ?? 0;
    if (owed > 0) d = recordPayment(d, by, m.id, Math.min(owed, t.amount_kes), 'mpesa', { mpesa_txn_id: t.id });
    if (t.amount_kes > owed) d = add(d, 'credit_ledger', ledgerRow(a, m.id, 'payment', t.amount_kes - Math.max(0, owed), { method: 'mpesa', mpesa_txn_id: t.id }));
  }
  d = patch(d, 'mpesa_txns', t.id, { status: 'matched', matched_type: m.type, matched_id: m.id, confidence: m.confidence });
  return person ? audit(d, a, 'match', 'mpesa_txns', t.id, { to: m.type }) : d;
}
export const ignoreTxn = (d: FruitData, a: Actor, id: ID): FruitData => { need(a, 'reconcile'); return audit(patch(d, 'mpesa_txns', id, { status: 'ignored' }), a, 'ignore', 'mpesa_txns', id, { was: { status: d.mpesa_txns.find((t) => t.id === id)?.status } }); };
/** Somebody said what a payment bought: the sale is written for exactly the money that came in, under the payer's own name when the book knows them. */
export function describePayment(d: FruitData, a: Actor, txn_id: ID, items: SaleItem[], customer_id?: ID | null): { data: FruitData; sale: Sale } {
  const t = find(d, 'mpesa_txns', txn_id, ['The payment', 'malipo hayo']);
  if (t.status === 'matched') fail('already', 'This payment is already written down.', 'Malipo haya yameshaandikwa.');
  return recordSale(d, a, { items, method: 'mpesa', customer_id: customer_id ?? payerCustomer(d, t)?.id ?? null, total_kes: t.amount_kes, mpesa_txn_id: t.id });
}
/** The app put a payment to a debt, an order or a sale it was not for: it waits for a word again. */
export function reopenPayment(d: FruitData, a: Actor, txn_id: ID): FruitData {
  need(a, 'reconcile');
  const t = find(d, 'mpesa_txns', txn_id, ['The payment', 'malipo hayo']);
  return t.status === 'matched' ? unmatch(d, a, t) : patch(d, 'mpesa_txns', t.id, { status: 'unmatched' });
}
/** M-Pesa sales nobody has confirmed after 15 minutes. */
export const pendingMpesa = (d: FruitData, at = Date.now()): Sale[] => liveSales(d.sales).filter((s) => s.mpesa_status === 'pending' && at - Date.parse(s.created_at) > 15 * 60_000);

// ── Messages ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function draftMessage(d: FruitData, a: Actor, m: { to_phone: string; body: string; purpose: FruitData['outbox'][number]['purpose']; customer_id?: ID | null; channel?: FruitData['outbox'][number]['channel']; /** The person opened WhatsApp with it: nothing waits for the owner. */ sent?: boolean }): FruitData {
  return add(d, 'outbox', { ...base(a), channel: m.channel ?? 'wa_link', to_phone: m.to_phone, body: m.body, purpose: m.purpose, status: m.sent ? 'sent' : 'draft', customer_id: m.customer_id ?? null, approved_by: m.sent ? a.id : null, sent_at: m.sent ? now(a) : null, deleted_at: null });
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
  // A field left undefined never replaces a default, the id above all: a row without one is lost when the app closes.
  const given = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as Partial<Row<T>>;
  if (row.id && (d[t] as Row<T>[]).some((r) => r.id === row.id)) return { data: patch(d, t, row.id, given), id: row.id };
  const full = { ...base(a), ...defaults, ...given } as Row<T>;
  return { data: add(d, t, full), id: full.id };
}
const needName = (s: string | undefined, what: string) => { if (s !== undefined && !s.trim()) fail('need_name', `${what} needs a name.`, 'Andika jina.'); };
export function saveProduct(d: FruitData, a: Actor, p: Partial<Product>) {
  need(a, 'settings'); needName(p.name_en, 'The fruit');
  const { data, id } = save(d, a, 'products', p, { key: null, name_sw: p.name_en ?? '', name_en: '', kind: 'fruit', stock_unit: 'piece' as StockUnit, ripen_days_min: 0, ripen_days_max: 2, life_days: 5, grades: ['A', 'B'], pieces_per_crate_hint: null, grams_per_piece_hint: null, photo: null, sort: d.products.length, active: true });
  return { data, id };
}
export function savePriceItem(d: FruitData, a: Actor, p: Partial<PriceItem>) {
  need(a, 'prices'); needName(p.label, 'The price');
  if (p.price_kes !== undefined) whole(p.price_kes, ['The price', 'Bei']);
  const old = d.price_items.find((x) => x.id === p.id);
  const r = save(d, a, 'price_items', p, { product_id: null, label: '', qty: 1, price_kes: 0, kind: 'piece', grade: null, active: true, sort: d.price_items.length });
  return old && p.price_kes !== undefined && p.price_kes !== old.price_kes ? { ...r, data: audit(r.data, a, 'price', 'price_items', r.id, { from: old.price_kes, to: p.price_kes, was: { price_kes: old.price_kes } }) } : r;
}
export function saveRecipe(d: FruitData, a: Actor, price_item_id: ID, lines: Recipe['lines']): FruitData {
  need(a, 'settings');
  const old = d.recipes.find((r) => r.price_item_id === price_item_id);
  return save(d, a, 'recipes', { id: old?.id, price_item_id, lines: lines.filter((l) => l.qty > 0) }, { price_item_id, lines: [] }).data;
}
/** A phone in the book's one form. A number too short to call is refused: it is found out only when someone needs it. */
export const phoned = <T extends { phone?: string }>(x: T): T => {
  if (x.phone === undefined) return x;
  const phone = tidyPhone(x.phone);
  if (phone && phone.replace(/\D/g, '').length < 9) fail('bad_phone', 'That phone number is not complete. Write it like 0712 345 678.', 'Nambari hiyo ya simu haijakamilika. Iandike kama 0712 345 678.');
  return { ...x, phone };
};
export function saveSupplier(d: FruitData, a: Actor, s: Partial<Supplier>) {
  need(a, 'suppliers'); needName(s.name, 'The supplier');
  return save(d, a, 'suppliers', phoned(s), { name: '', phone: '', kind: 'wholesaler', market: '', notes: '' });
}
export function saveCustomer(d: FruitData, a: Actor, c: Partial<Customer>) {
  if (a.kind !== 'system') need(a, 'customers');
  needName(c.name, 'The customer');
  if (a.role !== 'owner' && c.credit_limit_kes !== undefined && c.credit_limit_kes !== (d.customers.find((x) => x.id === c.id)?.credit_limit_kes ?? 0)) fail('not_allowed', 'Only the owner sets credit limits.', 'Ni mmiliki tu anayeweka kikomo cha deni.');
  const old = d.customers.find((x) => x.id === c.id);
  const r = save(d, a, 'customers', phoned(c), { name: '', nickname: '', phone: '', kind: 'regular', location_text: '', landmark: '', zone: '', credit_limit_kes: 0, notes: '' });
  return old ? { ...r, data: audit(r.data, a, 'edit', 'customers', r.id, { was: before(old, c) }) } : r;
}
/** The old values of the fields a change touches, so undo can put them back. */
const before = <T extends object>(old: T, change: Partial<T>): Partial<T> => Object.fromEntries(Object.keys(change).filter((k) => k !== 'id' && k !== 'created_at' && change[k as keyof T] !== undefined).map((k) => [k, old[k as keyof T] ?? null])) as Partial<T>;
export function saveStaff(d: FruitData, a: Actor, s: Partial<Staff>) {
  need(a, 'staff_admin'); needName(s.name, 'This person');
  const old = d.staff.find((x) => x.id === s.id);
  if (old?.role === 'owner' && (s.active === false || (s.role && s.role !== 'owner')) && d.staff.filter((x) => x.role === 'owner' && x.active).length < 2) fail('last_owner', 'The business needs an owner.', 'Biashara inahitaji mmiliki.');
  const r = save(d, a, 'staff', phoned(s), { name: '', phone: '', role: 'seller', active: true, food_cert_expires_on: null, photo: null, permissions: {} });
  return { ...r, data: audit(r.data, a, old ? 'change' : 'add', 'staff', r.id, { role: s.role, active: s.active, ...(old ? { was: before(old, s) } : {}) }) };
}
export function saveBusiness(d: FruitData, a: Actor, b: Partial<Business>): FruitData {
  need(a, 'settings'); needName(b.name, 'The business');
  return audit(patch(d, 'businesses', biz(d).id, phoned(b)), a, 'settings', 'businesses', biz(d).id, { was: before(biz(d), b) });
}
export function markCompliance(d: FruitData, a: Actor, item_id: ID, done_on: string, note = '', proof: string | null = null): FruitData {
  need(a, 'compliance');
  const c = find(d, 'compliance_items', item_id, ['The licence', 'leseni hiyo']);
  const n = patch(d, 'compliance_items', c.id, { last_done_on: done_on, next_due_on: nextDue(done_on, c.interval_days) });
  return audit(add(n, 'compliance_events', { ...base(a), item_id: c.id, done_on, proof_path: proof, by_staff_id: a.id, note: note || null }), a, 'renew', 'compliance_items', c.id, { was: { last_done_on: c.last_done_on, next_due_on: c.next_due_on } });
}
export function saveCompliance(d: FruitData, a: Actor, c: { id?: ID; kind: ComplianceKind; interval_days: number; next_due_on: string; subject_id?: ID | null; note?: string | null }) {
  need(a, 'compliance');
  return save(d, a, 'compliance_items', { ...c, subject_type: c.subject_id ? 'staff' : null }, { kind: c.kind, subject_type: null, subject_id: null, interval_days: 365, last_done_on: null, next_due_on: c.next_due_on, note: null });
}

// ── The calendar, what the agent remembers, gifts ──────────────────────────────────────────────────────────────────
/** Whose calendar: the owner's own and everyone's; a member of staff changes only their own. */
const ownEvent = (a: Actor, e: Pick<CalendarEvent, 'staff_id'>) => { if (a.role !== 'owner' && e.staff_id !== a.id) fail('not_yours', 'That one is not yours to change.', 'Hiyo si yako kubadilisha.'); };
/** The events a person sees: their own, and those for everyone. The owner also sees what is booked for the staff. */
export const eventsFor = (d: FruitData, a: Pick<Actor, 'id' | 'role'>): CalendarEvent[] => d.calendar_events.filter((e) => !e.deleted_at && (a.role === 'owner' || e.staff_id === null || e.staff_id === a.id));
/** The events that ring on this person's phone. */
export const ringsFor = (d: FruitData, id: ID | null): CalendarEvent[] => d.calendar_events.filter((e) => !e.deleted_at && (e.staff_id === null || e.staff_id === id));
export function saveEvent(d: FruitData, a: Actor, e: Partial<CalendarEvent>): { data: FruitData; id: ID } {
  if (e.title !== undefined && !e.title.trim()) fail('need_title', 'Say what it is for.', 'Sema ni ya nini.');
  const old = d.calendar_events.find((x) => x.id === e.id);
  if (!old && !e.starts_on) fail('need_day', 'Choose a day.', 'Chagua siku.');
  ownEvent(a, old ?? { staff_id: e.staff_id === undefined ? a.id : e.staff_id });
  const row: Partial<CalendarEvent> = {
    ...e, ...(e.title === undefined ? {} : { title: e.title.replace(/\s+/g, ' ').trim().slice(0, 120) }), ...(e.repeat_every === undefined ? {} : { repeat_every: Math.min(365, Math.max(1, Math.round(e.repeat_every) || 1)) }),
    ...(e.alarm_before === undefined ? {} : { alarm_before: Math.min(10_080, Math.max(0, Math.round(e.alarm_before) || 0)) }), ...(e.alarm_sound === undefined || isSound(e.alarm_sound) ? {} : { alarm_sound: null }),
  };
  const r = save(d, a, 'calendar_events', row, { title: '', notes: '', kind: 'other', starts_on: '', start_time: null, repeat: 'none', repeat_every: 1, repeat_until: null, alarm: true, alarm_before: 0, alarm_sound: null, remind_days: [], done_dates: [], made_by: a.kind === 'assistant' ? 'agent' : 'person', staff_id: a.id, deleted_at: null });
  return { id: r.id, data: old ? audit(r.data, a, 'move_event', 'calendar_events', r.id, { was: before(old, row) }) : audit(r.data, a, 'book', 'calendar_events', r.id, { was: { deleted_at: now(a) } }) };
}
export function dropEvent(d: FruitData, a: Actor, id: ID): FruitData {
  const e = find(d, 'calendar_events', id, ['That event', 'tukio hilo']);
  ownEvent(a, e);
  return audit(patch(d, 'calendar_events', id, { deleted_at: now(a) }), a, 'drop_event', 'calendar_events', id, { was: { deleted_at: null } });
}
/** One day of it is done (or not after all). Whoever it rings for may answer it. */
export function finishEvent(d: FruitData, a: Actor, id: ID, day: string, done = true): FruitData {
  const e = find(d, 'calendar_events', id, ['That event', 'tukio hilo']);
  if (e.staff_id !== null) ownEvent(a, e);
  const days = new Set(e.done_dates);
  if (done) days.add(day); else days.delete(day);
  return audit(patch(d, 'calendar_events', id, { done_dates: [...days].sort() }), a, 'finish_event', 'calendar_events', id, { was: { done_dates: e.done_dates } });
}
export function keepInMind(d: FruitData, a: Actor, m: { text: string; about?: FruitData['memories'][number]['about']; about_id?: ID | null }): { data: FruitData; id: ID } {
  const text = m.text.replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!text) fail('empty', 'Tell me what to remember.', 'Niambie nikumbuke nini.');
  const row = { ...base(a), text, about: m.about ?? null, about_id: m.about_id ?? null, staff_id: a.id, deleted_at: null };
  return { id: row.id, data: audit(add(d, 'memories', row), a, 'remember', 'memories', row.id, { was: { deleted_at: now(a) } }) };
}
export const forgetMemory = (d: FruitData, a: Actor, id: ID): FruitData => audit(patch(d, 'memories', id, { deleted_at: now(a) }), a, 'forget', 'memories', id, { was: { deleted_at: null } });
/** What a person may read back: the owner everything, the staff what they themselves asked it to keep. */
export const memoriesFor = (d: FruitData, a: Pick<Actor, 'id' | 'role'>): FruitData['memories'] => d.memories.filter((m) => !m.deleted_at && (a.role === 'owner' || m.staff_id === a.id));
/** A gift for coming back. When the gift is something from the stall, it leaves the stock as given away. */
export function giveReward(d0: FruitData, a: Actor, r: { customer_id: ID; gift: string; visits: number; price_item_id?: ID | null }): FruitData {
  need(a, 'customers');
  find(d0, 'customers', r.customer_id, ['The customer', 'mteja huyo']);
  let d = d0;
  const item = r.price_item_id ? d.price_items.find((i) => i.id === r.price_item_id && i.product_id) : undefined;
  if (item?.product_id) { d = makeMissingCups(d, a, item, item.qty); d = recordSpoilage(d, { ...a, role: 'owner' }, { product_id: item.product_id, qty: item.qty, reason: 'gift', kind: 'give' }).data; }
  const row = { ...base(a), customer_id: r.customer_id, gift: r.gift.trim().slice(0, 120), visits: r.visits, staff_id: a.id, deleted_at: null };
  return audit(add(d, 'rewards', row), a, 'gift', 'rewards', row.id, { was: { deleted_at: now(a) } });
}
/** What the agent did, in its own words, so it can say later what happened. */
export const logAgent = (d: FruitData, a: Actor, tool: string, args: unknown, text: string, money: number | null = null): FruitData =>
  add(d, 'agent_actions', { ...base(a), profile: a.role === 'owner' ? 'owner' : 'staff', on_behalf_of: a.id, tool, args, result: { text }, money_kes: money, confirmed_at: null, undo_of: null });

export function markRead(d: FruitData, a: Actor): FruitData {
  return { ...d, notifications: d.notifications.map((n) => (n.read_at ? n : { ...n, read_at: now(a) })) };
}

// ── Undo ───────────────────────────────────────────────────────────────────────────────────────────────────────────
/** One thing somebody did that can be taken back. All its rows carry the same moment (`at`). */
interface Step { at: string; by: ID | null; what: Named; run: () => FruitData; sale?: boolean }
const undoNote = (id: ID) => `undo ${id}`;
const takeBack = (d: FruitData, a: Actor, moves: StockMove[]): FruitData => add(d, 'stock_moves', ...moves.map((m) => move(a, { product_id: m.product_id, batch_id: m.batch_id, kind: 'return', qty: -m.qty, ref_type: 'void', ref_id: m.id, reason: 'undo' })));
const untouched = (d: FruitData, b: Batch) => { if (onHand(d, b) !== received(d, b)) fail('used', 'Some of what you bought last is already sold or used. Count the stock instead.', 'Baadhi ya ulivyonunua mwisho tayari vimeuzwa au kutumika. Hesabu stoo badala yake.'); };
/** The batch never came: it counts as 0 received, and keeps its rows. */
const emptyBatch = (d: FruitData, a: Actor, b: Batch) => add(d, 'stock_moves', move(a, { product_id: b.product_id, batch_id: b.id, kind: 'count_adjust', qty: -received(d, b), reason: 'counted', ref_type: 'void', ref_id: b.id }));
function undoCups(d0: FruitData, a: Actor, b: Batch): FruitData {
  untouched(d0, b);
  return emptyBatch(add(d0, 'stock_moves', ...d0.stock_moves.filter((m) => m.ref_type === 'cups' && m.ref_id === b.id).map((m) => move(a, { product_id: m.product_id, batch_id: m.batch_id, kind: m.kind, qty: -m.qty, ref_type: 'cups', ref_id: b.id, reason: m.reason ?? 'undo' }))), a, b);
}
function undoPurchase(d0: FruitData, a: Actor, id: ID): FruitData {
  const lines = new Set(d0.purchase_lines.filter((l) => l.purchase_id === id).map((l) => l.id));
  let d = d0;
  for (const b of d0.batches.filter((x) => lines.has(x.purchase_line_id ?? ''))) { untouched(d, b); d = emptyBatch(d, a, b); }
  for (const l of d0.supplier_ledger.filter((x) => x.purchase_id === id)) d = add(d, 'supplier_ledger', supplierRow(a, l.supplier_id, 'adjustment', l.type === 'payment' ? l.amount_kes : -l.amount_kes, { note: undoNote(l.id) }));
  return patch(d, 'purchases', id, { deleted_at: now(a) });
}
/** The orders a payment had settled wait for their money again. */
function unpay(d0: FruitData, a: Actor, orders: Order[]): FruitData {
  return orders.reduce((d, o) => add(patch(d, 'orders', o.id, { payment_status: o.pickup ? 'unpaid' : 'pay_on_delivery', method: null, mpesa_txn_id: null }), 'order_events', { ...base(a), order_id: o.id, status: o.status, at: now(a), by_staff_id: a.id, note: 'undo' }), d0);
}
const settledAt = (d: FruitData, at: string): Order[] => d.order_events.filter((e) => e.status === 'paid' && e.note === 'debt' && e.at === at).flatMap((e) => d.orders.filter((o) => o.id === e.order_id));
function undoPayments(d0: FruitData, a: Actor, rows: CreditRow[]): FruitData {
  return add(d0, 'credit_ledger', ...rows.map((l) => ledgerRow(a, l.customer_id, 'adjustment', l.type === 'payment' ? l.amount_kes : -l.amount_kes, { order_id: l.order_id, note: undoNote(l.id) })));
}
/** An M-Pesa payment that was given to the wrong sale, order or customer. */
function unmatch(d0: FruitData, a: Actor, t: FruitData['mpesa_txns'][number]): FruitData {
  const gone = undoneRows(d0.credit_ledger);
  const rows = d0.credit_ledger.filter((l) => l.mpesa_txn_id === t.id && !gone.has(l.id));
  let d = undoPayments(d0, a, rows);
  d = unpay(d, a, [...d0.orders.filter((o) => o.mpesa_txn_id === t.id), ...rows.filter((l) => !l.order_id).flatMap((l) => settledAt(d0, l.created_at))]);
  for (const x of d0.sales.filter((y) => y.mpesa_txn_id === t.id && !y.void_of)) d = patch(d, 'sales', x.id, { mpesa_status: 'pending', mpesa_txn_id: null });
  return patch(d, 'mpesa_txns', t.id, { status: 'unmatched', matched_type: null, matched_id: null, confidence: null });
}
/** What was done to an order and not taken back, the newest last. */
const eventsOf = (d: FruitData, id: ID) => d.order_events.filter((e) => e.order_id === id).reduce<FruitData['order_events']>((stack, e) => (e.note === 'undo' ? stack.slice(0, -1) : [...stack, e]), []);
/** The sale of a cancelled order as it was: its own day, its own person, its own fruit. Null when some of that fruit has been sold since. */
function unvoid(d0: FruitData, a: Actor, o: Order): FruitData | null {
  const v = d0.sales.filter((x) => x.order_id === o.id && x.void_of).pop();
  if (!v) return null;
  const back = d0.stock_moves.filter((m) => m.created_at === v.created_at && (m.ref_type === 'void' || m.ref_type === 'cups'));
  const d = add(patch(d0, 'sales', v.id, { void_of: null, note: 'undo' }), 'stock_moves', ...back.map((m) => ({ ...m, ...base(a), staff_id: a.id, at: now(a), qty: -m.qty })));
  return d.batches.some((b) => onHand(d, b) < 0) ? null : d;
}
function undoOrderStep(d0: FruitData, a: Actor, o: Order, status: OrderStatus | 'paid', before: OrderStatus): FruitData {
  if (status === 'paid') {
    const t = d0.mpesa_txns.find((x) => x.id === o.mpesa_txn_id);
    const gone = undoneRows(d0.credit_ledger);
    return t ? unmatch(d0, a, t) : unpay(undoPayments(d0, a, d0.credit_ledger.filter((l) => l.order_id === o.id && l.type === 'payment' && !gone.has(l.id))), a, [o]);
  }
  let d = patch(d0, 'orders', o.id, { status: before, delivered_at: null });
  if (status === 'delivered' || status === 'collected') { const gone = undoneRows(d.credit_ledger); d = undoPayments(d, a, d.credit_ledger.filter((l) => l.order_id === o.id && l.type === 'charge' && !gone.has(l.id))); }
  // A packed order has its sale; one that is not packed has none.
  const sale = orderSale(d, o.id);
  if (before === 'new' && sale) d = undoSale(d, a, sale, 'undo');
  if (before !== 'new' && !sale) d = unvoid(d, a, o) ?? sellOrder(d, a, o);
  return add(d, 'order_events', { ...base(a), order_id: o.id, status: before, at: now(a), by_staff_id: a.id, note: 'undo' });
}
function undoCount(d0: FruitData, a: Actor, id: ID): FruitData {
  const d = add(d0, 'stock_moves', ...d0.stock_moves.filter((m) => m.ref_type === 'count' && m.ref_id === id).map((m) => move(a, { product_id: m.product_id, batch_id: m.batch_id, kind: m.kind, qty: -m.qty, ref_type: 'count', ref_id: id, reason: m.reason })));
  return patch(d, 'stock_counts', id, { lines: [], missing_units: 0, missing_kes: 0, note: 'undo' });
}
function undoCrateCount(d0: FruitData, a: Actor, m: StockMove): FruitData {
  const line = d0.purchase_lines.find((l) => l.id === d0.batches.find((b) => b.id === m.batch_id)?.purchase_line_id);
  const d = patch(add(d0, 'stock_moves', move(a, { product_id: m.product_id, batch_id: m.batch_id, kind: 'count_adjust', qty: -m.qty, reason: 'counted', ref_type: 'void', ref_id: m.id })), 'batches', m.batch_id as ID, { estimated: !!line?.estimated });
  return line ? recost(d, line.purchase_id) : d;
}
function unprice(d0: FruitData, a: Actor, id: ID, was: Partial<FruitData['purchases'][number]>): FruitData {
  const lines = new Set(d0.purchase_lines.filter((l) => l.purchase_id === id).map((l) => l.id));
  const gone = undoneRows(d0.supplier_ledger);
  let d: FruitData = { ...d0, purchase_lines: d0.purchase_lines.map((l) => (lines.has(l.id) ? { ...l, cost_kes: 0 } : l)), batches: d0.batches.map((b) => (lines.has(b.purchase_line_id ?? '') ? { ...b, unit_cost_kes_milli: null } : b)) };
  for (const l of d0.supplier_ledger.filter((x) => x.purchase_id === id && !gone.has(x.id))) d = add(d, 'supplier_ledger', supplierRow(a, l.supplier_id, 'adjustment', l.type === 'payment' ? l.amount_kes : -l.amount_kes, { note: undoNote(l.id) }));
  return patch(d, 'purchases', id, was);
}
/** Everything done since `from` that can be taken back, one step for each thing a person did. */
function steps(d: FruitData, a: Actor, from: string): Step[] {
  const out: Step[] = [];
  const new_ = <T extends { created_at: string }>(rows: T[]) => rows.filter((r) => r.created_at >= from);
  const step = (at: string, by: ID | null, what: Named, run: Step['run'], sale = false) => out.push({ at, by, what, run, sale });
  const fruit = (id: ID, n: number): Named => { const p = d.products.find((x) => x.id === id); return p ? [amountOf(p, n, 'en'), amountOf(p, n, 'sw')] : ['fruit', 'matunda']; };
  const kind = (id: ID): Named => { const p = d.products.find((x) => x.id === id); return p ? [named(p, 2).replace(/^of /, ''), p.name_sw.toLowerCase()] : ['fruit', 'matunda']; };
  const called = (id: ID | null, t: 'customers' | 'suppliers') => (d[t] as Array<{ id: ID; name: string }>).find((x) => x.id === id)?.name ?? '';
  // In one moment, what the fruit came with first: a purchase, then cups, then what was done with them.
  for (const p of new_(d.purchases)) if (!p.deleted_at) step(p.created_at, p.staff_id, ['what you bought last', 'ununuzi wa mwisho'], () => undoPurchase(d, a, p.id));
  const back = new Set(d.stock_moves.filter((m) => m.ref_type === 'void').map((m) => m.ref_id));
  for (const b of new_(d.batches)) {
    const by = b.purchase_line_id ? undefined : d.stock_moves.find((m) => m.ref_type === 'cups' && m.ref_id === b.id)?.staff_id ?? d.audit_log.find((x) => x.action === 'cups' && x.entity_id === b.id)?.actor_id;
    if (by && !back.has(b.id) && !d.sales.some((s) => s.created_at === b.created_at)) step(b.created_at, by, [`${fruit(b.product_id, b.qty_in)[0]} made`, `${fruit(b.product_id, b.qty_in)[1]} zilizotengenezwa`], () => undoCups(d, a, b));
  }
  for (const s of new_(liveSales(d.sales))) if (!s.order_id) step(s.created_at, s.staff_id, [`the sale of ${kes(s.amount_kes)}`, `mauzo ya ${kes(s.amount_kes)}`], () => voidSale(d, a, s.id, 'undo'), true);

  const thrown = new Map<string, StockMove[]>();
  for (const m of new_(d.stock_moves)) {
    if (back.has(m.id) || m.ref_type) continue;
    if (['spoil', 'own_use', 'give'].includes(m.kind)) { const k = `${m.created_at}|${m.staff_id}|${m.product_id}|${m.kind}`; thrown.set(k, [...(thrown.get(k) ?? []), m]); }
    if (m.reason === 'counted') step(m.created_at, m.staff_id, [`the count of the ${kind(m.product_id)[0]}`, `hesabu ya ${kind(m.product_id)[1]}`], () => undoCrateCount(d, a, m));
  }
  // One spoilage can come from several batches: all of its moves go back.
  for (const all of thrown.values()) {
    const m = all[0] as StockMove;
    const n = fruit(m.product_id, -sum(all, (x) => x.qty));
    step(m.created_at, m.staff_id, m.kind === 'spoil' ? [`${n[0]} thrown away`, `${n[1]} zilizotupwa`] : m.kind === 'give' ? [`${n[0]} given away`, `${n[1]} zilizogawiwa`] : [`${n[0]} for yourselves`, `${n[1]} mlizokula`], () => takeBack(d, a, all));
  }
  const gone = undoneRows(d.credit_ledger);
  for (const l of new_(d.credit_ledger)) {
    if (l.order_id || l.sale_id || l.mpesa_txn_id || gone.has(l.id) || l.type === 'adjustment') continue;
    const who = called(l.customer_id, 'customers');
    step(l.created_at, l.created_by, l.type === 'payment' ? [`the payment of ${kes(l.amount_kes)} from ${who}`, `malipo ya ${kes(l.amount_kes)} ya ${who}`] : [`the debt of ${kes(l.amount_kes)}, ${who}`, `deni la ${kes(l.amount_kes)} la ${who}`], () => unpay(undoPayments(d, a, [l]), a, l.type === 'payment' ? settledAt(d, l.created_at) : []));
  }
  for (const e of new_(d.expenses)) if (!e.deleted_at) step(e.created_at, e.staff_id, [`the expense of ${kes(e.amount_kes)}`, `matumizi ya ${kes(e.amount_kes)}`], () => patch(d, 'expenses', e.id, { deleted_at: now(a) }));
  const paidBack = undoneRows(d.supplier_ledger);
  for (const l of new_(d.supplier_ledger)) if (l.type === 'payment' && !l.purchase_id && !paidBack.has(l.id)) step(l.created_at, l.created_by, [`the payment of ${kes(l.amount_kes)} to ${called(l.supplier_id, 'suppliers')}`, `malipo ya ${kes(l.amount_kes)} kwa ${called(l.supplier_id, 'suppliers')}`], () => add(d, 'supplier_ledger', supplierRow(a, l.supplier_id, 'adjustment', l.amount_kes, { note: undoNote(l.id) })));
  for (const c of new_(d.stock_counts)) if (c.lines.length) step(c.created_at, c.staff_id, ['the stock count', 'hesabu ya stoo'], () => undoCount(d, a, c.id));
  for (const id of new Set(new_(d.order_events).map((e) => e.order_id))) {
    const o = d.orders.find((x) => x.id === id);
    const done = eventsOf(d, id);
    const e = done[done.length - 1];
    if (!o || !e || e.at < from || (e.status === 'paid' && e.note === 'debt')) continue;
    if (done.length === 1) { if (e.status === 'new' && o.placed_via !== 'order_page') step(e.at, e.by_staff_id, [`order ${o.code}`, `oda ${o.code}`], () => setOrderStatus(d, { ...a, role: 'owner' }, id, 'cancelled', 'undo')); continue; }
    const before = ([...done.slice(0, -1)].reverse().find((x) => x.status !== 'paid')?.status as OrderStatus | undefined) ?? 'new';
    const did: Named = e.status === 'paid' ? ['paid', 'imelipwa'] : STATUS_NAMES[e.status];
    step(e.at, e.by_staff_id, [`marking order ${o.code} as ${did[0]}`, `kuandika oda ${o.code} kuwa ${did[1]}`], () => undoOrderStep(d, a, o, e.status, before));
  }
  const taken = new Set(d.audit_log.filter((x) => x.action === 'undo').map((x) => (x.diff as { of?: ID } | null)?.of));
  for (const x of new_(d.audit_log)) {
    const was = (x.diff as { was?: Record<string, unknown> } | null)?.was;
    if (!x.entity_id || taken.has(x.id)) continue;
    const id = x.entity_id;
    const mark = (n: FruitData) => audit(n, a, 'undo', x.entity, id, { of: x.id });
    const t = x.action === 'match' ? d.mpesa_txns.find((y) => y.id === id && y.status === 'matched') : undefined;
    if (t) step(x.created_at, x.actor_id, [`the M-Pesa match of ${kes(t.amount_kes)}`, `ulinganisho wa M-Pesa wa ${kes(t.amount_kes)}`], () => mark(unmatch(d, a, t)));
    else if (was && x.action === 'price' && x.entity === 'purchases') step(x.created_at, x.actor_id, ['the price of the purchase', 'bei ya ununuzi'], () => mark(unprice(d, a, id, was)));
    else if (was) step(x.created_at, x.actor_id, UNDO_NAMES[x.action] ?? ['the last change', 'badiliko la mwisho'], () => mark(patch(d, x.entity as Table, id, was as never)));
  }
  if (a.role === 'owner') {
    const drafts = new_(d.outbox).filter((o) => o.status === 'draft' && !o.deleted_at);
    for (const at of new Set(drafts.map((o) => o.created_at))) step(at, a.id, ['the messages that were ready', 'ujumbe uliokuwa tayari'], () => drafts.filter((o) => o.created_at === at).reduce((n, o) => patch(n, 'outbox', o.id, { deleted_at: now(a) }), d));
  }
  return out;
}
const UNDO_NAMES: Record<string, Named> = { markdown: ['the lower price', 'bei iliyoshushwa'], price: ['the new price', 'bei mpya'], renew: ['the licence date', 'tarehe ya leseni'], delete: ['the deleted expense', 'matumizi yaliyofutwa'], ignore: ['setting that payment aside', 'kuweka malipo hayo kando'],
  edit: ['the change to the customer', 'badiliko la mteja'], change: ['the change to that person', 'badiliko la mfanyakazi huyo'], settings: ['the change in Settings', 'badiliko la Mipangilio'],
  book: ['what was booked last', 'kilichopangwa mwisho'], move_event: ['the change in the calendar', 'badiliko la kalenda'], drop_event: ['taking it off the calendar', 'kuondoa kwenye kalenda'], finish_event: ['marking it done', 'kuandika kuwa imekamilika'],
  remember: ['what I was asked to remember', 'nilichoombwa kukumbuka'], forget: ['forgetting that', 'kusahau hilo'], gift: ['the gift', 'zawadi'] };
/** Take back what this person just did. The owner, when that is more than ten minutes ago, takes back the last thing anyone did today.
 *  `at`: exactly the action of that moment (the Undo on a message), never a newer or an older one. `sale`: the last sale. */
export function undoLast(d: FruitData, a: Actor, { at, sale }: { at?: string; sale?: boolean } = {}): { data: FruitData; what: Named } {
  const today = businessDay(now(a), biz(d).business_day_start);
  const all = steps(d, a, at ?? startOf(today, biz(d).business_day_start)).filter((x) => (!at || x.at === at) && (!sale || x.sale));
  const last = (xs: Step[]) => [...xs].sort((x, y) => x.at.localeCompare(y.at)).pop();
  const mine = last(all.filter((x) => x.by === a.id));
  const s = a.role === 'owner' && !at && !(mine && Date.parse(now(a)) - Date.parse(mine.at) <= 10 * 60_000) ? last(all.filter((x) => x.by)) : mine;
  if (!s) return fail('nothing', 'There is nothing to undo.', 'Hakuna cha kurudisha.');
  // Closing the day counts fruit and cups in the same moment: taking half of it back would leave a wrong day.
  if (d.cash_sessions.some((c) => c.created_at === s.at)) fail('closed', 'The day is closed. Close it again to count again.', 'Siku imefungwa. Ifunge tena ili kuhesabu upya.');
  if (!canUndo(a.role, a.id, a.id ?? '', s.at, Date.parse(now(a)))) fail('too_late', 'You can undo your own work for two minutes. After that, ask the owner.', 'Unaweza kurudisha kazi yako kwa dakika mbili. Baada ya hapo, mwombe mmiliki.');
  const who = s.by === a.id ? '' : d.staff.find((x) => x.id === s.by)?.name;
  return { data: s.run(), what: who ? [`${s.what[0]}, ${who}`, `${s.what[1]}, ${who}`] : s.what };
}
/** The price that keeps the owner's target margin at the newest crate price (7.3). Advice only. */
export function priceAdvice(d: FruitData, item: PriceItem): number | null {
  const p = d.products.find((x) => x.id === item.product_id);
  const b = d.batches.filter((x) => x.product_id === item.product_id && x.unit_cost_kes_milli && received(d, x) > 0).sort((x, y) => y.received_at.localeCompare(x.received_at))[0];
  if (!p || !b?.unit_cost_kes_milli) return null;
  const u = unitsIn(item, p);
  return round5((u * b.unit_cost_kes_milli) / 1000 / (1 - biz(d).settings.target_margin_pct / 100));
}
export { can, onHand, orderMap };
