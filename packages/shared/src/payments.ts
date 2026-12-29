// A payment that came in with nobody saying what it was for: what it most likely bought, and writing the answer down.
import { itemName, lineName } from './catalogue';
import { addDays, kes, num, weight } from './money';
import { payerCustomer } from './loyalty';
import { lowered, productOnHand } from './stock';
import type { SaleItem } from './engine';
import type { FruitData, ID, Lang, MpesaTxn, PriceItem, SaleLine } from './types';

/** Payments that still need a word, the newest first. */
export const waitingPayments = (d: FruitData): MpesaTxn[] => d.mpesa_txns.filter((t) => t.status === 'unmatched').sort((a, b) => b.tx_time.localeCompare(a.tx_time));
export const oddPayments = (d: FruitData): MpesaTxn[] => d.mpesa_txns.filter((t) => t.status === 'suspicious').sort((a, b) => b.tx_time.localeCompare(a.tx_time));

const price = (d: FruitData, i: PriceItem) => { const low = lowered(d, i); return low?.all ? { kes: low.price, batch_id: low.batch.id } : { kes: i.price_kes, batch_id: null }; };
/** How many of a tile an amount buys exactly; a kilo price takes any amount. Null when it does not come out even. */
export function fits(d: FruitData, i: PriceItem, amount: number): SaleItem | null {
  const p = price(d, i);
  if (i.kind === 'weight') return { price_item_id: i.id, money: amount, batch_id: p.batch_id };
  return p.kes > 0 && amount % p.kes === 0 ? { price_item_id: i.id, qty: amount / p.kes, batch_id: p.batch_id } : null;
}
/** "Two mango heaps" for KSh 200 when somebody says only "mangoes": the tile of that fruit the money comes out even on. */
export function boughtWith(d: FruitData, product_id: ID, amount: number): SaleItem | null {
  const tiles = d.price_items.filter((i) => i.active && i.product_id === product_id && i.kind !== 'crate');
  const even = tiles.filter((i) => i.kind !== 'weight').map((i) => fits(d, i, amount)).filter((x): x is SaleItem => !!x).sort((a, b) => (a.qty ?? 0) - (b.qty ?? 0));
  const kilo = tiles.find((i) => i.kind === 'weight');
  return even[0] ?? (kilo ? fits(d, kilo, amount) : null);
}
export function itemWords(d: FruitData, i: SaleItem, lang: Lang): string {
  const t = d.price_items.find((x) => x.id === i.price_item_id);
  if (!t) return '';
  if (t.kind !== 'weight') return `${num(i.qty ?? 1)} × ${itemName(d, t, lang)}`;
  const grams = i.grams ?? (i.money ? Math.round((i.money * t.qty) / price(d, t).kes) : (i.qty ?? 1) * t.qty);
  return lineName(d, { sale_id: '', price_item_id: t.id, label: t.label, qty_items: 1, qty_units: grams, unit_price_kes: t.price_kes, line_kes: i.money ?? 0, grams } as SaleLine, lang) || weight(grams);
}
export interface Guess { label: string; items: SaleItem[] }
/** The likeliest things an amount bought: what this person usually takes first, then what sells most at the stall and comes out even. */
export function guessItems(d: FruitData, t: Pick<MpesaTxn, 'amount_kes' | 'phone' | 'payer_name' | 'tx_time'>, lang: Lang, most = 3): Guess[] {
  const since = addDays(t.tx_time.slice(0, 10), -14);
  const mine = payerCustomer(d, t);
  const sales = new Map(d.sales.filter((s) => s.created_at >= since || s.customer_id === mine?.id).map((s) => [s.id, s]));
  const score = new Map<ID, number>();
  for (const l of d.sale_lines) { const s = sales.get(l.sale_id); if (s && l.price_item_id) score.set(l.price_item_id, (score.get(l.price_item_id) ?? 0) + (mine && s.customer_id === mine.id ? 50 : 1)); }
  const live = d.price_items.filter((i) => i.active && i.product_id && i.kind !== 'crate' && (['cup', 'juice', 'platter'].includes(i.kind) || productOnHand(d, i.product_id) > 0)).sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0));
  const out: Array<{ items: SaleItem[]; s: number }> = [];
  const worth = (i: SaleItem, amount = 0) => (score.get(i.price_item_id) ?? 0) / Math.max(1, (i.qty ?? 1) - 3) - (i.money && amount ? 5 : 0);
  for (const i of live) {
    const one = fits(d, i, t.amount_kes);
    // By the kilo any amount fits, so it is only offered for a weight people ask for: a quarter, a half, a whole kilo.
    const grams = i.kind === 'weight' ? (t.amount_kes * i.qty) / price(d, i).kes : 0;
    if (one && (i.kind === 'weight' ? grams >= 240 && grams <= 5000 && Math.abs(grams / 250 - Math.round(grams / 250)) < 0.03 : (one.qty ?? 1) <= 12)) out.push({ items: [one], s: worth(one, t.amount_kes) });
  }
  // Two different things: one or two of the first, and the rest in the second.
  if (out.length < most) for (const a of live.slice(0, 10)) for (const n of [1, 2]) {
    if (a.kind === 'weight') continue;
    const p = price(d, a);
    const rest = t.amount_kes - n * p.kes;
    if (rest <= 0) continue;
    for (const b of live.slice(0, 10)) { if (b.id === a.id || b.kind === 'weight') continue; const two = fits(d, b, rest); if (two && (two.qty ?? 1) <= 6) out.push({ items: [{ price_item_id: a.id, qty: n, batch_id: p.batch_id }, two], s: (worth({ price_item_id: a.id, qty: n }) + worth(two)) / 4 }); }
  }
  const seen = new Set<string>();
  return out.sort((x, y) => y.s - x.s).map(({ items }) => ({ items, label: items.map((i) => itemWords(d, i, lang)).join(' + ') }))
    .filter((g) => { const k = g.label.split(' + ').sort().join(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, most);
}
/** What a payment bought, once it is known: "2 × Mango heap of 4"; the debt or the order it settled. '' while nobody has said. */
export function paidFor(d: FruitData, t: MpesaTxn, lang: Lang): string {
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  if (t.matched_type === 'order') return L(`Order ${d.orders.find((o) => o.id === t.matched_id)?.code ?? ''}`, `Oda ${d.orders.find((o) => o.id === t.matched_id)?.code ?? ''}`);
  if (t.matched_type === 'debt') return L(`Debt, ${d.customers.find((c) => c.id === t.matched_id)?.name ?? ''}`, `Deni, ${d.customers.find((c) => c.id === t.matched_id)?.name ?? ''}`);
  if (t.matched_type !== 'sale') return '';
  return d.sale_lines.filter((l) => l.sale_id === t.matched_id).map((l) => (l.grams ? lineName(d, l, lang) : `${num(l.qty_items)} × ${lineName(d, l, lang)}`)).join(', ') || kes(t.amount_kes);
}
