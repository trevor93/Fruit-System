// What every tool of the assistant shares: finding the fruit, the price tile, the customer someone means, asking back,
// and saying it in the person's language.
import { z } from 'zod';
import * as E from './engine';
import { type Card, type CardRow, type StickerId } from './cards';
import { amountOf, CONFIRM_ABOVE, itemName, lineName, named, wordsFor } from './catalogue';
import { type Actor, WriteError } from './engine';
import { findByName } from './fuzzy';
import { BASE_VOCAB, type Vocab, type Waiting } from './intent';
import { businessDay, kes, num, plural, sum, unitPrice, units } from './money';
import { type Chip, type Focus, type Fx } from './proactive';
import { type Period, periodDays, report } from './reports';
import { lowered } from './stock';
import { biz, type Customer, type ExpenseCategory, type FruitData, type ID, type ItemKind, type Lang, type PriceItem, type Product, type SaleLine, type Supplier } from './types';

export interface ToolCtx { actor: Actor; lang: Lang; now: Date; confirmed?: boolean; /** What was talked about last. */ focus?: Focus }
export interface ToolResult { ok: boolean; data: FruitData; text: string; card?: Card; sticker?: StickerId; confirm?: string; ask?: boolean; json?: unknown;
  /** The question at the end wants an amount: this call, with the amount added, is what the answer means. */
  next?: Waiting;
  /** Buttons under the answer, what the phone does next, and what "it" means from now on. */
  chips?: Chip[]; fx?: Fx; about?: Partial<Focus> }

export const METHOD = z.enum(['cash', 'mpesa', 'credit']).default('cash');
export const PERIOD = z.enum(['today', 'yesterday', 'week', 'month']).default('today');
export const UNIT = z.enum(['piece', 'heap', 'weight', 'cup', 'juice', 'platter', 'crate']);
export const name = z.string().trim().min(1).max(120);
export const amount = z.number().int().positive().max(5_000_000);
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const ITEM = z.object({
  product: name.describe('The fruit or the name on the price tile, e.g. "mango", "fruit salad"'), unit: UNIT.optional().describe('How it is sold; "weight" means by the kilo'),
  qty: z.number().positive().max(10_000).optional(), grams: z.number().positive().max(1_000_000).optional().describe('For a weight item'), money: z.number().positive().max(1_000_000).optional().describe('Sell this many shillings of a weight item'),
  each_kes: z.number().positive().optional().describe('The price of the heap meant, when a fruit has two'),
});
export const TIME = z.string().regex(/^(asubuhi|mchana|jioni|\d{2}:\d{2})$/);

export interface Tool { about: string; schema: z.ZodRawShape; who: Array<'owner' | 'seller' | 'delivery'>; run: (d: FruitData, a: any, c: ToolCtx) => ToolResult }
export const L = (c: ToolCtx, en: string, sw: string) => (c.lang === 'sw' ? sw : en);
export const tn = (d: FruitData, c: ToolCtx, i: PriceItem) => itemName(d, i, c.lang);
export const pn = (c: ToolCtx, p: Pick<Product, 'name_en' | 'name_sw'> | undefined) => (p ? (c.lang === 'sw' ? p.name_sw : p.name_en) : '?');
export const today = (d: FruitData, c: ToolCtx) => businessDay(c.now, biz(d).business_day_start);
export const say = (data: FruitData, text: string, x: Partial<ToolResult> = {}): ToolResult => ({ ok: true, data, text, ...x });
export const ask = (data: FruitData, text: string): ToolResult => ({ ok: false, data, text, ask: true });
export const confirm = (data: FruitData, text: string): ToolResult => ({ ok: false, data, text, confirm: text });

export const vocabOf = (d: FruitData): Vocab[] => {
  const mine = d.products.filter((p) => p.active && p.kind === 'fruit').map((p) => ({ name: p.name_en, words: wordsFor(p) }));
  return mine.length ? [...mine, ...BASE_VOCAB.filter((b) => !mine.some((m) => m.name === b.name))] : BASE_VOCAB;
};
export class Ask extends Error { constructor(message: string, public next?: Waiting) { super(message); } }
/** What someone said, in the units the fruit is kept in. By weight: a plain number is kilos, as on the till. By the
 *  piece: a weight becomes pieces when the book knows what one weighs. Nothing said: ask, never guess. */
export function inStock(c: ToolCtx, p: Product, n: number | undefined, grams: number | undefined, next?: Waiting): number {
  const many = named(p, 2);
  if (p.stock_unit === 'gram') {
    if (grams !== undefined) return Math.round(grams);
    // A plain 200 is more likely grams, or a count of the berries: nobody means 200 kilos without saying so.
    return n === undefined || n >= 100 ? askFor(L(c, `How many kilos ${many}?`, `Kilo ngapi za ${p.name_sw.toLowerCase()}?`), next) : Math.round(n * 1000);
  }
  if (grams === undefined) return n ?? askFor(L(c, `How many ${many}?`, `${p.name_sw} ngapi?`), next);
  if (!p.grams_per_piece_hint) return askFor(L(c, `I count ${many} one by one. How many are there?`, `${p.name_sw} nazihesabu moja moja. Ni ngapi?`), next);
  return Math.round(grams / p.grams_per_piece_hint);
}
export const askFor = (text: string, next?: Waiting): never => { throw new Ask(text, next); };
export function product(d: FruitData, c: ToolCtx, q: string): Product {
  const live = d.products.filter((p) => p.active);
  const exact = live.filter((p) => wordsFor(p).includes(q.toLowerCase()));
  const hit = exact.length ? exact : findByName(live, q, (p) => [p.name_en, p.name_sw, ...wordsFor(p)]);
  if (hit.length === 1) return hit[0] as Product;
  if (!q) throw new Ask(L(c, 'Which fruit?', 'Tunda gani?'));
  throw new Ask(hit.length ? L(c, `Which one: ${hit.map((p) => p.name_en).join(' or ')}?`, `Gani: ${hit.map((p) => p.name_sw).join(' au ')}?`) : L(c, `I do not have "${q}" in your stall. Add it in Settings.`, `Sina "${q}" kwenye duka lako. Iongeze kwenye Mipangilio.`));
}
/** The price tile someone means: "fungu tatu za embe" → the mango heap. Two that fit: ask which. */
export function tile(d: FruitData, c: ToolCtx, i: z.infer<typeof ITEM>): PriceItem {
  const live = d.price_items.filter((x) => x.active);
  const made = findByName(live.filter((x) => ['cup', 'juice', 'platter'].includes(x.kind)), i.product, (x) => { const p = d.products.find((y) => y.id === x.product_id); return [x.label, p?.name_en ?? '', p?.name_sw ?? '']; });
  if (i.unit && ['cup', 'juice', 'platter'].includes(i.unit)) {
    // "Passion juice": the fruit is heard first, so look for the drink made of it.
    const first = (s?: string) => s?.toLowerCase().split(' ')[0] ?? '-';
    const f = d.products.find((p) => p.name_en === i.product);
    const of = live.filter((x) => x.kind === i.unit);
    const its = f ? of.filter((x) => { const p = d.products.find((y) => y.id === x.product_id); return !!p && (p.name_en.toLowerCase().includes(first(f.name_en)) || p.name_sw.toLowerCase().includes(first(f.name_sw))); }) : [];
    const same = made.length ? made : its.length ? its : of;
    if (same.length === 1) return same[0] as PriceItem;
    throw new Ask(same.length ? L(c, `Which one: ${same.map((x) => tn(d, c, x)).join(' or ')}?`, `Gani: ${same.map((x) => tn(d, c, x)).join(' au ')}?`) : L(c, 'There is no cup or juice with that name. Add it in Settings.', 'Hakuna kikombe au juisi ya jina hilo. Iongeze kwenye Mipangilio.'));
  }
  let p: Product;
  try { p = product(d, c, i.product); } catch (e) { if (made.length === 1) return made[0] as PriceItem; throw e; }
  const of = live.filter((x) => x.product_id === p.id);
  const kind: ItemKind = i.unit ?? (i.grams || i.money ? 'weight' : 'piece');
  let fit = of.filter((x) => x.kind === kind);
  if (i.each_kes) fit = fit.filter((x) => x.price_kes === i.each_kes || lowered(d, x)?.price === i.each_kes);
  if (fit.length === 1) return fit[0] as PriceItem;
  if (fit.length > 1) throw new Ask(L(c, `Which one: ${fit.map((x) => `${tn(d, c, x)} at ${kes(x.price_kes)}`).join(' or ')}?`, `Gani: ${fit.map((x) => `${tn(d, c, x)} ya ${kes(x.price_kes)}`).join(' au ')}?`));
  if (kind === 'weight' && i.money && !i.grams) throw new Ask(L(c, `How many ${named(p, 2)}?`, `${p.name_sw} ngapi?`));
  if (kind === 'weight') throw new Ask(L(c, `${p.name_en} has no kilo price. What is it?`, `${p.name_sw} haina bei ya kilo. Ni ngapi?`));
  if (!i.unit && of.length === 1) return of[0] as PriceItem;
  throw new Ask(of.length ? L(c, `How do you sell it: ${of.map((x) => `${tn(d, c, x)} at ${kes(x.price_kes)}`).join(' or ')}?`, `Unauza vipi: ${of.map((x) => `${tn(d, c, x)} ${kes(x.price_kes)}`).join(' au ')}?`) : L(c, `${p.name_en} has no price yet. Add one in Settings.`, `${p.name_sw} haina bei bado. Iongeze kwenye Mipangilio.`));
}
/** Marked-down fruit sells at its lower price when that price was said, or when no other of it is left. */
export const saleItem = (d: FruitData, c: ToolCtx, i: z.infer<typeof ITEM>, each?: number): E.SaleItem => { const t = tile(d, c, i); const low = lowered(d, t); return { price_item_id: t.id, batch_id: low && (low.all || low.price === (i.each_kes ?? each)) ? low.batch.id : null, ...(t.kind === 'weight' ? { grams: i.grams ?? (i.qty ? i.qty * t.qty : undefined), money: i.money } : { qty: i.qty ?? 1 }) }; };
export function person<T extends { id: ID; name: string }>(c: ToolCtx, rows: T[], q: string, names: (r: T) => string[], what: [string, string]): T {
  const hit = findByName(rows, q, names);
  if (hit.length === 1) return hit[0] as T;
  throw new Ask(!q ? L(c, `Which ${what[0]}?`, `${what[1]} gani?`) : hit.length ? L(c, `Which ${what[0]}: ${hit.slice(0, 4).map((x) => x.name).join(' or ')}?`, `${what[1]} gani: ${hit.slice(0, 4).map((x) => x.name).join(' au ')}?`) : L(c, `I do not find ${q}. Add them first.`, `Simpati ${q}. Mwongeze kwanza.`));
}
export const customer = (d: FruitData, c: ToolCtx, q: string): Customer => person(c, d.customers, q, (x) => [x.name, x.nickname], ['customer', 'Mteja']);
/** For a sale, a debt or an order: a name the book does not have becomes a new customer, after a yes. */
export class NewCustomer extends Error { constructor(public who: string) { super(who); } }
/** A "name" that cannot be found again once it is written, like "%", is not one. */
export const customerOrNew = (d: FruitData, c: ToolCtx, q: string): Customer => { if (findByName([q], q, (x) => [x]).length && !findByName(d.customers, q, (x) => [x.name, x.nickname]).length) throw new NewCustomer(q); return customer(d, c, q); };
export const supplier = (d: FruitData, c: ToolCtx, q: string): Supplier => person(c, d.suppliers, q, (x) => [x.name, x.market], ['supplier', 'Msambazaji']);
export const show = (d: FruitData, id: ID, n: number) => units(n, d.products.find((p) => p.id === id)?.stock_unit ?? 'piece');
export const priceOf = (d: FruitData, c: ToolCtx, id: ID, milli: number) => unitPrice(milli, d.products.find((p) => p.id === id)?.stock_unit ?? 'piece', c.lang === 'sw');
export const methodName = (c: ToolCtx, m: string) => ({ cash: L(c, 'cash', 'cash'), mpesa: 'M-Pesa', credit: L(c, 'credit', 'deni'), split: L(c, 'split', 'mchanganyiko') })[m] ?? m;
export const big = (c: ToolCtx, n: number) => n > CONFIRM_ABOVE && !c.confirmed;
export const periodName = (c: ToolCtx, p: Period) => ({ today: L(c, 'Today', 'Leo'), yesterday: L(c, 'Yesterday', 'Jana'), week: L(c, 'The last 7 days', 'Siku 7 zilizopita'), month: L(c, 'The last 30 days', 'Siku 30 zilizopita') })[p];

export function sell(d: FruitData, c: ToolCtx, items: Array<z.infer<typeof ITEM>>, method: 'cash' | 'mpesa' | 'credit', customerId: ID | null, { busy = false, said, unsure, agreed }: { busy?: boolean; said?: number; unsure?: boolean; agreed?: number } = {}): ToolResult {
  const list = items.map((i) => saleItem(d, c, i, said && items.length === 1 ? said / (i.qty ?? 1) : undefined));
  const lines = list.map((i) => E.priceLine(d, i));
  const total = agreed ?? sum(lines, (l) => l.line_kes);
  const name = (l: E.PricedLine) => (l.grams === null ? tn(d, c, l.item) : lineName(d, { sale_id: '', price_item_id: l.item.id, label: l.label, qty_items: 1, qty_units: l.units, unit_price_kes: l.unit_price_kes, line_kes: l.line_kes, grams: l.grams } as SaleLine, c.lang));
  const text = lines.map((l) => `${l.grams === null ? `${num(l.qty_items)} × ` : ''}${name(l)}${l.markdown ? L(c, ' at the lower price', ' kwa bei iliyopunguzwa') : ''}`).join(', ');
  // Another price was said than the one on the till: never save a different amount without a word.
  if (said !== undefined && said !== total && !c.confirmed) return {
    ...confirm(d, L(c, `At your prices ${text} is ${kes(total)}, not ${kes(said)}. Record ${kes(total)}?`, `Kwa bei zako ${text} ni ${kes(total)}, si ${kes(said)}. Niandike ${kes(total)}?`)),
    // The price was agreed with the customer: the owner may write the money really taken.
    ...(c.actor.role === 'owner' ? { chips: [{ label: L(c, `They paid ${kes(said)}`, `Alilipa ${kes(said)}`), call: { tool: 'record_sale', args: { items, method, agreed_kes: said, ...(customerId ? { customer: d.customers.find((x) => x.id === customerId)?.name } : {}) } } }] } : {}),
  };
  if ((unsure && !c.confirmed) || big(c, total)) return confirm(d, L(c, `Record ${text} for ${kes(total)}, ${methodName(c, method)}?`, `Niandike ${text}, ${kes(total)}, ${methodName(c, method)}?`));
  let r;
  try { r = E.recordSale(d, c.actor, { items: list, method, customer_id: customerId, busy, allowOverLimit: c.confirmed, total_kes: agreed }); } catch (e) {
    if (e instanceof WriteError && e.code === 'over_limit') return confirm(d, `${E.wordsOf(e, c.lang)} ${L(c, 'Record it anyway?', 'Niandike hata hivyo?')}`);
    throw e;
  }
  const waiting = r.sale.mpesa_status === 'pending';
  return say(r.data, L(c, `Recorded: ${text}, ${kes(total)}, ${methodName(c, method)}${waiting ? ' (waiting for M-Pesa)' : ''}.`, `Nimeandika: ${text}, ${kes(total)}, ${methodName(c, method)}${waiting ? ' (nasubiri M-Pesa)' : ''}.`), {
    card: { type: 'receipt', title: L(c, 'Sale', 'Mauzo'), rows: lines.map((l) => ({ label: name(l), sub: l.grams === null ? `${num(l.qty_items)} × ${kes(l.unit_price_kes)}` : `${kes(l.unit_price_kes)} ${L(c, 'a kilo', 'kwa kilo')}`, value: kes(agreed && lines.length === 1 ? agreed : l.line_kes) })), total: kes(total), note: methodName(c, method) },
    sticker: 'sold', json: { sale_id: r.sale.id, total_kes: total, method, mpesa_status: r.sale.mpesa_status },
  });
}
export const ownerOnly = (c: ToolCtx) => L(c, 'That is for the owner only.', 'Hiyo ni ya mwenye biashara tu.');
export function money(d: FruitData, c: ToolCtx, p: Period, of?: string): ToolResult {
  const { from, to } = periodDays(p, today(d, c));
  const owner = c.actor.role === 'owner';
  // As on Today: a seller sees today's money, and only what they took themselves.
  if (!owner && p !== 'today') return { ok: false, data: d, text: ownerOnly(c) };
  const r = report(owner ? d : { ...d, sales: d.sales.filter((s) => s.staff_id === c.actor.id) }, from, to);
  const title = owner ? periodName(c, p) : L(c, 'Your sales today', 'Mauzo yako ya leo');
  if (of) {
    const f = product(d, c, of);
    const row = r.products.find((x) => x.product_id === f.id);
    return say(d, L(c, `${title}: ${amountOf(f, row?.units ?? 0, 'en')} sold, ${kes(row?.revenue ?? 0)}.`, `${title}: ${amountOf(f, row?.units ?? 0, 'sw')} zimeuzwa, ${kes(row?.revenue ?? 0)}.`), { json: { from, to, product: f.name_en, units: row?.units ?? 0, revenue_kes: row?.revenue ?? 0 } });
  }
  const rows: CardRow[] = [{ label: 'Cash', value: kes(r.cash) }, { label: 'M-Pesa', value: kes(r.mpesa) }, { label: L(c, 'Credit', 'Deni'), value: kes(r.credit) }, { label: L(c, 'Sales', 'Mauzo'), value: num(r.count) }];
  if (owner && r.costs_known && r.revenue) rows.push({ label: L(c, 'Profit', 'Faida'), value: kes(r.profit), tone: r.profit >= 0 ? 'leaf' : 'rot' });
  return say(d, L(c, `${title}: ${kes(r.revenue)} from ${plural(r.count, 'sale')}. Cash ${kes(r.cash)}, M-Pesa ${kes(r.mpesa)}, credit ${kes(r.credit)}.`, `${title}: ${kes(r.revenue)}, mauzo ${num(r.count)}. Cash ${kes(r.cash)}, M-Pesa ${kes(r.mpesa)}, deni ${kes(r.credit)}.`), {
    card: { type: 'stats', title, rows, total: kes(r.revenue), go: owner ? 'ripoti' : undefined }, json: { from, to, revenue_kes: r.revenue, sales: r.count, cash_kes: r.cash, mpesa_kes: r.mpesa, credit_kes: r.credit, ...(owner ? { profit_kes: r.profit, spoiled_kes: r.spoiled_kes } : {}) },
  });
}
export const findOrder = (d: FruitData, c: ToolCtx, code: string) => {
  const flat = (s: string) => s.toUpperCase().replace(/[^A-Z\d]/g, '');
  // People say the number and leave the phone's letter out; two phones can share a number.
  const same = d.orders.filter((x) => x.code.replace(/\D/g, '') === code.replace(/\D/g, ''));
  const o = same.find((x) => flat(x.code) === flat(code)) ?? (same.length === 1 ? same[0] : undefined);
  if (!o && same.length) throw new Ask(L(c, `Which one: ${same.map((x) => `${x.code}, ${d.customers.find((y) => y.id === x.customer_id)?.name ?? ''}`).join(' or ')}?`, `Ipi: ${same.map((x) => `${x.code}, ${d.customers.find((y) => y.id === x.customer_id)?.name ?? ''}`).join(' au ')}?`));
  if (!o || (!E.allOrders(c.actor) && o.rider_id !== c.actor.id)) throw new Ask(L(c, `I do not find order ${code}.`, `Simpati oda ${code}.`));
  return o;
};
export const SPENT: Record<ExpenseCategory, [string, string]> = { transport: ['transport', 'usafiri'], market_fee: ['market fee', 'ushuru wa soko'], stall_rent: ['stall rent', 'kodi ya kibanda'], bags_cups: ['bags and cups', 'mifuko na vikombe'], water: ['water', 'maji'], ice: ['ice', 'barafu'], knives_boards: ['knives and boards', 'visu na mbao'], wages: ['wages', 'mishahara'], licence: ['licence', 'leseni'], scale: ['scale', 'mizani'], phone: ['airtime', 'simu'], other: ['other expenses', 'mengine'] };
export const OWNER: Tool['who'] = ['owner'];
export const STALL: Tool['who'] = ['owner', 'seller'];
export const ALL: Tool['who'] = ['owner', 'seller', 'delivery'];
