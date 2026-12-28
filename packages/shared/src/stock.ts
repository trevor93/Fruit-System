// Batches, FIFO, freshness, markdowns (sections 7.2 to 7.5). On hand is always worked out from the moves, never typed in.
import { addDays, businessDay, daysBetween, round5, sum } from './money';
import type { Batch, FruitData, PriceItem, Product, PurchaseLine, StockMove } from './types';

const cache = new WeakMap<StockMove[], Map<string, number>>();
/** Sum of the moves of every batch (cached per moves array: the records are immutable). */
function moved(moves: StockMove[]): Map<string, number> {
  let m = cache.get(moves);
  if (!m) {
    m = new Map();
    for (const x of moves) if (x.batch_id) m.set(x.batch_id, (m.get(x.batch_id) ?? 0) + x.qty);
    cache.set(moves, m);
  }
  return m;
}
export const onHand = (d: FruitData, b: Batch): number => b.qty_in + (moved(d.stock_moves).get(b.id) ?? 0);
/** The units a batch really brought: the first estimate plus the counted correction. */
export const received = (d: FruitData, b: Batch): number => b.qty_in + sum(d.stock_moves.filter((m) => m.batch_id === b.id && m.reason === 'counted'), (m) => m.qty);
/** The batches of purchases that were taken back. */
export function undoneBatches(d: FruitData): Set<string> {
  const gone = new Set(d.purchases.filter((p) => p.deleted_at).map((p) => p.id));
  const lines = new Set(gone.size ? d.purchase_lines.filter((l) => gone.has(l.purchase_id)).map((l) => l.id) : []);
  return new Set(lines.size ? d.batches.filter((b) => lines.has(b.purchase_line_id ?? '')).map((b) => b.id) : []);
}

/** Batches with stock, the one to sell first at the top (earliest sell-by, then oldest). */
export function openBatches(d: FruitData, productId?: string, grade?: string | null): Batch[] {
  return d.batches
    .filter((b) => (!productId || b.product_id === productId) && (!grade || !b.grade || b.grade === grade) && onHand(d, b) > 0)
    .sort((a, b) => a.received_at.localeCompare(b.received_at) || a.id.localeCompare(b.id));
}
export const productOnHand = (d: FruitData, productId: string): number => sum(openBatches(d, productId), (b) => onHand(d, b));

export interface Draw { batch: Batch | null; qty: number; short?: boolean }
/** Take units oldest batch first; `prefer` is taken from first ("sell yesterday's first", a marked-down tile). */
export function fifo(d: FruitData, productId: string, qty: number, o: { prefer?: string | null; grade?: string | null } = {}): Draw[] {
  const list = openBatches(d, productId, o.grade);
  const first = o.prefer ? list.filter((b) => b.id === o.prefer) : [];
  const out: Draw[] = [];
  let left = qty;
  // Marked-down fruit sells from its own tile, so the normal tile takes it last.
  const rest = list.filter((x) => !first.includes(x));
  for (const b of [...first, ...rest.filter((x) => !x.markdown_unit_kes_milli), ...rest.filter((x) => x.markdown_unit_kes_milli)]) {
    if (left <= 0) break;
    const take = Math.min(left, onHand(d, b));
    out.push({ batch: b, qty: take });
    left -= take;
  }
  // More sold than the book holds (an estimate was low): never stop the queue. The engine adds a count_adjust.
  if (left > 0) out.push({ batch: d.batches.filter((b) => b.product_id === productId).sort((a, b) => b.received_at.localeCompare(a.received_at))[0] ?? null, qty: left, short: true });
  return out;
}

export type Freshness = 'fresh' | 'ripe' | 'sell_today';
export const daysLeft = (b: Pick<Batch, 'sell_by'>, today: string): number => daysBetween(today, b.sell_by);
export function freshness(b: Pick<Batch, 'sell_by'>, today: string): Freshness {
  const n = daysLeft(b, today);
  return n > 2 ? 'fresh' : n >= 1 ? 'ripe' : 'sell_today';
}
/** 0 to 1: the length of the freshness ribbon. */
export const lifeLeft = (b: Batch, today: string, start: string): number =>
  Math.max(0.06, Math.min(1, daysLeft(b, today) / Math.max(1, daysBetween(businessDay(b.received_at, start), b.sell_by))));

export type Ripeness = 'unripe' | 'ripe' | 'very_ripe';
/** ripe_from and sell_by from the product's days, moved by how ripe it was bought and its grade. */
export function dates(p: Pick<Product, 'ripen_days_min' | 'ripen_days_max' | 'life_days'>, receivedDay: string, ripeness: Ripeness = 'ripe', grade: string | null = null) {
  const ripen = ripeness === 'unripe' ? p.ripen_days_max : ripeness === 'ripe' ? p.ripen_days_min : 0;
  const cut = (ripeness === 'very_ripe' ? Math.ceil(p.life_days / 2) : ripeness === 'ripe' ? 0 : -1) + (grade === 'B' ? 1 : 0);
  return { ripe_from: addDays(receivedDay, ripen), sell_by: addDays(receivedDay, Math.max(0, p.life_days - cut)) };
}

/** The line's cost plus its share (by value) of the trip's transport and fees; whole shillings that add up exactly. */
export function landedCosts(lines: Array<Pick<PurchaseLine, 'cost_kes'>>, extra: number): number[] {
  const total = sum(lines, (l) => l.cost_kes);
  let left = extra;
  return lines.map((l, i) => {
    const share = i === lines.length - 1 ? left : Math.round(total > 0 ? (extra * l.cost_kes) / total : extra / lines.length);
    left -= share;
    return l.cost_kes + share;
  });
}
export const unitMilli = (landed: number, qty: number): number => (qty > 0 ? Math.round((landed * 1000) / qty) : 0);

/** What the units of a move cost, signed like the move (out is negative). It follows the batch, so a price or a count added later corrects it. */
export const moveCost = (m: Pick<StockMove, 'qty' | 'batch_id'>, batches: Map<string, Batch>): number => (m.qty * ((m.batch_id && batches.get(m.batch_id)?.unit_cost_kes_milli) || 0)) / 1000;
export const batchMap = (d: FruitData): Map<string, Batch> => new Map(d.batches.map((b) => [b.id, b]));

/** What one piece weighs, for a fruit counted by the piece that also has a kilo price. */
export const pieceGrams = (p: Pick<Product, 'grams_per_piece_hint'>): number => p.grams_per_piece_hint || 150;
/** The stock units in one of a price tile: 3 for a heap of 3; a kilo of oranges is 5.6 of them. */
export const unitsIn = (item: Pick<PriceItem, 'kind' | 'qty'>, p: Pick<Product, 'stock_unit' | 'grams_per_piece_hint'> | null | undefined): number => (item.kind === 'weight' && p?.stock_unit === 'piece' ? item.qty / pieceGrams(p) : item.qty);
/** The price of a tile when it sells from this batch: its markdown when it has one, never above the normal price. */
export function priceFrom(item: PriceItem, b: Batch | null, p: Product | null = null): number {
  if (!b?.markdown_unit_kes_milli) return item.price_kes;
  const u = unitsIn(item, p);
  return Math.min(item.price_kes, round5((u * b.markdown_unit_kes_milli) / 1000));
}
/** The marked-down batch a tile can sell from, its price there, and whether no other fruit is left at the full price. */
export function lowered(d: FruitData, item: PriceItem): { batch: Batch; price: number; all: boolean } | null {
  if (!item.product_id) return null;
  const open = openBatches(d, item.product_id, item.grade);
  const batch = open.find((b) => b.markdown_unit_kes_milli);
  const price = priceFrom(item, batch ?? null, d.products.find((p) => p.id === item.product_id) ?? null);
  return batch && price < item.price_kes ? { batch, price, all: open.every((b) => b.markdown_unit_kes_milli) } : null;
}
/** The product's own price per stock unit × 1000: the cheapest of its tiles, so a markdown is below all of them. */
export function unitPriceMilli(d: FruitData, productId: string): number | null {
  const p = d.products.find((x) => x.id === productId);
  const prices = d.price_items.filter((i) => i.product_id === productId && i.active && i.kind !== 'crate').map((i) => (i.price_kes * 1000) / unitsIn(i, p));
  return prices.length ? Math.round(Math.min(...prices)) : null;
}

export interface MarkdownAdvice { batch: Batch; units: number; expected: number; unit_milli: number; at_cost: boolean; below_cost: boolean }
/**
 * Mark down when a batch turns ripe (or must go today) and holds more than will sell before its sell-by day.
 * Price: the current price less the step, but not below cost ("selling at cost beats throwing away").
 */
export function markdownAdvice(d: FruitData, b: Batch, today: string, perDay: number, stepPct: number): MarkdownAdvice | null {
  if (b.markdown_unit_kes_milli || freshness(b, today) === 'fresh') return null;
  const units = onHand(d, b);
  const expected = Math.round(perDay * Math.max(1, daysLeft(b, today)));
  const price = unitPriceMilli(d, b.product_id);
  if (!price || units <= expected) return null;
  const cut = Math.round(price * (1 - stepPct / 100));
  const cost = b.unit_cost_kes_milli ?? 0;
  const unit_milli = Math.min(price, Math.max(cost, cut));
  return { batch: b, units, expected, unit_milli, at_cost: cost > cut, below_cost: unit_milli < cost };
}

/** The median days from receiving to spoiling for a product: a suggestion for its life days (at least 5 records). */
export function learnedLife(d: FruitData, productId: string, start: string): number | null {
  const batches = batchMap(d);
  const days = d.stock_moves
    .filter((m) => m.kind === 'spoil' && m.product_id === productId && m.batch_id && batches.has(m.batch_id))
    .map((m) => daysBetween(businessDay((batches.get(m.batch_id as string) as Batch).received_at, start), businessDay(m.at, start)))
    .sort((a, b) => a - b);
  return days.length >= 5 ? (days[Math.floor(days.length / 2)] as number) : null;
}
