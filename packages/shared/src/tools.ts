// The assistant's tools (section 9.3), one implementation: the offline assistant on the phone runs them on its copy of
// the book, and agent/fruit-mcp runs the same code for the live Hermes assistant. Every number in a reply comes from here.
import { z } from 'zod';
import { alerts, COMPLIANCE_NAMES, countAlarm, missingIn, sellToday } from './alerts';
import { bought, packs as packText } from './briefs';
import { type Card, type CardRow, isSticker, STICKERS, type StickerId } from './cards';
import { dayMoney } from './cash';
import { amountOf, CONFIRM_ABOVE, itemName, lineName, lineText, listOf, named, wordsFor } from './catalogue';
import { dueList } from './compliance';
import * as E from './engine';
import { type Actor, WriteError } from './engine';
import { findByName } from './fuzzy';
import { type Vocab, type Waiting, BASE_VOCAB } from './intent';
import { balances, debtors, reminderText, supplierBalances } from './ledger';
import { addDays, businessDay, cap, dayWords, kes, num, plural, round5, sum, unitPrice, units, weight } from './money';
import { type Action, canUser } from './permissions';
import { buyingPlan } from './plan';
import { report, periodDays, type Period } from './reports';
import { lowered, onHand, openBatches, productOnHand } from './stock';
import { windowsLeft, windowTime, windowWords } from './swtime';
import { biz, type ComplianceKind, type Customer, type ExpenseCategory, type FruitData, type ID, type ItemKind, type Lang, type OrderStatus, type PriceItem, type Product, type SaleLine, type Supplier } from './types';

export interface ToolCtx { actor: Actor; lang: Lang; now: Date; confirmed?: boolean }
export interface ToolResult { ok: boolean; data: FruitData; text: string; card?: Card; sticker?: StickerId; confirm?: string; ask?: boolean; json?: unknown;
  /** The question at the end wants an amount: this call, with the amount added, is what the answer means. */
  next?: Waiting }

const METHOD = z.enum(['cash', 'mpesa', 'credit']).default('cash');
const PERIOD = z.enum(['today', 'yesterday', 'week', 'month']).default('today');
const UNIT = z.enum(['piece', 'heap', 'weight', 'cup', 'juice', 'platter', 'crate']);
const name = z.string().trim().min(1).max(120);
const amount = z.number().int().positive().max(5_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ITEM = z.object({
  product: name.describe('The fruit or the name on the price tile, e.g. "mango", "fruit salad"'), unit: UNIT.optional().describe('How it is sold; "weight" means by the kilo'),
  qty: z.number().positive().max(10_000).optional(), grams: z.number().positive().max(1_000_000).optional().describe('For a weight item'), money: z.number().positive().max(1_000_000).optional().describe('Sell this many shillings of a weight item'),
  each_kes: z.number().positive().optional().describe('The price of the heap meant, when a fruit has two'),
});
const TIME = z.string().regex(/^(asubuhi|mchana|jioni|\d{2}:\d{2})$/);

interface Tool { about: string; schema: z.ZodRawShape; who: Array<'owner' | 'seller' | 'delivery'>; run: (d: FruitData, a: any, c: ToolCtx) => ToolResult }
const L = (c: ToolCtx, en: string, sw: string) => (c.lang === 'sw' ? sw : en);
const tn = (d: FruitData, c: ToolCtx, i: PriceItem) => itemName(d, i, c.lang);
const pn = (c: ToolCtx, p: Pick<Product, 'name_en' | 'name_sw'> | undefined) => (p ? (c.lang === 'sw' ? p.name_sw : p.name_en) : '?');
const today = (d: FruitData, c: ToolCtx) => businessDay(c.now, biz(d).business_day_start);
const say = (data: FruitData, text: string, x: Partial<ToolResult> = {}): ToolResult => ({ ok: true, data, text, ...x });
const ask = (data: FruitData, text: string): ToolResult => ({ ok: false, data, text, ask: true });
const confirm = (data: FruitData, text: string): ToolResult => ({ ok: false, data, text, confirm: text });

export const vocabOf = (d: FruitData): Vocab[] => {
  const mine = d.products.filter((p) => p.active && p.kind === 'fruit').map((p) => ({ name: p.name_en, words: wordsFor(p) }));
  return mine.length ? [...mine, ...BASE_VOCAB.filter((b) => !mine.some((m) => m.name === b.name))] : BASE_VOCAB;
};
class Ask extends Error { constructor(message: string, public next?: Waiting) { super(message); } }
/** What someone said, in the units the fruit is kept in. By weight: a plain number is kilos, as on the till. By the
 *  piece: a weight becomes pieces when the book knows what one weighs. Nothing said: ask, never guess. */
function inStock(c: ToolCtx, p: Product, n: number | undefined, grams: number | undefined, next?: Waiting): number {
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
const askFor = (text: string, next?: Waiting): never => { throw new Ask(text, next); };
function product(d: FruitData, c: ToolCtx, q: string): Product {
  const live = d.products.filter((p) => p.active);
  const exact = live.filter((p) => wordsFor(p).includes(q.toLowerCase()));
  const hit = exact.length ? exact : findByName(live, q, (p) => [p.name_en, p.name_sw, ...wordsFor(p)]);
  if (hit.length === 1) return hit[0] as Product;
  if (!q) throw new Ask(L(c, 'Which fruit?', 'Tunda gani?'));
  throw new Ask(hit.length ? L(c, `Which one: ${hit.map((p) => p.name_en).join(' or ')}?`, `Gani: ${hit.map((p) => p.name_sw).join(' au ')}?`) : L(c, `I do not have "${q}" in your stall. Add it in Settings.`, `Sina "${q}" kwenye duka lako. Iongeze kwenye Mipangilio.`));
}
/** The price tile someone means: "fungu tatu za embe" → the mango heap. Two that fit: ask which. */
function tile(d: FruitData, c: ToolCtx, i: z.infer<typeof ITEM>): PriceItem {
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
const saleItem = (d: FruitData, c: ToolCtx, i: z.infer<typeof ITEM>, each?: number): E.SaleItem => { const t = tile(d, c, i); const low = lowered(d, t); return { price_item_id: t.id, batch_id: low && (low.all || low.price === (i.each_kes ?? each)) ? low.batch.id : null, ...(t.kind === 'weight' ? { grams: i.grams ?? (i.qty ? i.qty * t.qty : undefined), money: i.money } : { qty: i.qty ?? 1 }) }; };
function person<T extends { id: ID; name: string }>(c: ToolCtx, rows: T[], q: string, names: (r: T) => string[], what: [string, string]): T {
  const hit = findByName(rows, q, names);
  if (hit.length === 1) return hit[0] as T;
  throw new Ask(!q ? L(c, `Which ${what[0]}?`, `${what[1]} gani?`) : hit.length ? L(c, `Which ${what[0]}: ${hit.slice(0, 4).map((x) => x.name).join(' or ')}?`, `${what[1]} gani: ${hit.slice(0, 4).map((x) => x.name).join(' au ')}?`) : L(c, `I do not find ${q}. Add them first.`, `Simpati ${q}. Mwongeze kwanza.`));
}
const customer = (d: FruitData, c: ToolCtx, q: string): Customer => person(c, d.customers, q, (x) => [x.name, x.nickname], ['customer', 'Mteja']);
/** For a sale, a debt or an order: a name the book does not have becomes a new customer, after a yes. */
class NewCustomer extends Error { constructor(public who: string) { super(who); } }
/** A "name" that cannot be found again once it is written, like "%", is not one. */
const customerOrNew = (d: FruitData, c: ToolCtx, q: string): Customer => { if (findByName([q], q, (x) => [x]).length && !findByName(d.customers, q, (x) => [x.name, x.nickname]).length) throw new NewCustomer(q); return customer(d, c, q); };
const supplier = (d: FruitData, c: ToolCtx, q: string): Supplier => person(c, d.suppliers, q, (x) => [x.name, x.market], ['supplier', 'Msambazaji']);
const show = (d: FruitData, id: ID, n: number) => units(n, d.products.find((p) => p.id === id)?.stock_unit ?? 'piece');
const priceOf = (d: FruitData, c: ToolCtx, id: ID, milli: number) => unitPrice(milli, d.products.find((p) => p.id === id)?.stock_unit ?? 'piece', c.lang === 'sw');
const methodName = (c: ToolCtx, m: string) => ({ cash: L(c, 'cash', 'cash'), mpesa: 'M-Pesa', credit: L(c, 'credit', 'deni'), split: L(c, 'split', 'mchanganyiko') })[m] ?? m;
const big = (c: ToolCtx, n: number) => n > CONFIRM_ABOVE && !c.confirmed;
const periodName = (c: ToolCtx, p: Period) => ({ today: L(c, 'Today', 'Leo'), yesterday: L(c, 'Yesterday', 'Jana'), week: L(c, 'The last 7 days', 'Siku 7 zilizopita'), month: L(c, 'The last 30 days', 'Siku 30 zilizopita') })[p];

function sell(d: FruitData, c: ToolCtx, items: Array<z.infer<typeof ITEM>>, method: 'cash' | 'mpesa' | 'credit', customerId: ID | null, { busy = false, said, unsure }: { busy?: boolean; said?: number; unsure?: boolean } = {}): ToolResult {
  const list = items.map((i) => saleItem(d, c, i, said && items.length === 1 ? said / (i.qty ?? 1) : undefined));
  const lines = list.map((i) => E.priceLine(d, i));
  const total = sum(lines, (l) => l.line_kes);
  const name = (l: E.PricedLine) => (l.grams === null ? tn(d, c, l.item) : lineName(d, { sale_id: '', price_item_id: l.item.id, label: l.label, qty_items: 1, qty_units: l.units, unit_price_kes: l.unit_price_kes, line_kes: l.line_kes, grams: l.grams } as SaleLine, c.lang));
  const text = lines.map((l) => `${l.grams === null ? `${num(l.qty_items)} × ` : ''}${name(l)}${l.markdown ? L(c, ' at the lower price', ' kwa bei iliyopunguzwa') : ''}`).join(', ');
  // Another price was said than the one on the till: never save a different amount without a word.
  if (said !== undefined && said !== total && !c.confirmed) return confirm(d, L(c, `At your prices ${text} is ${kes(total)}, not ${kes(said)}. Record ${kes(total)}?`, `Kwa bei zako ${text} ni ${kes(total)}, si ${kes(said)}. Niandike ${kes(total)}?`));
  if ((unsure && !c.confirmed) || big(c, total)) return confirm(d, L(c, `Record ${text} for ${kes(total)}, ${methodName(c, method)}?`, `Niandike ${text}, ${kes(total)}, ${methodName(c, method)}?`));
  let r;
  try { r = E.recordSale(d, c.actor, { items: list, method, customer_id: customerId, busy, allowOverLimit: c.confirmed }); } catch (e) {
    if (e instanceof WriteError && e.code === 'over_limit') return confirm(d, `${E.wordsOf(e, c.lang)} ${L(c, 'Record it anyway?', 'Niandike hata hivyo?')}`);
    throw e;
  }
  const waiting = r.sale.mpesa_status === 'pending';
  return say(r.data, L(c, `Recorded: ${text}, ${kes(total)}, ${methodName(c, method)}${waiting ? ' (waiting for M-Pesa)' : ''}.`, `Nimeandika: ${text}, ${kes(total)}, ${methodName(c, method)}${waiting ? ' (nasubiri M-Pesa)' : ''}.`), {
    card: { type: 'receipt', title: L(c, 'Sale', 'Mauzo'), rows: lines.map((l) => ({ label: name(l), sub: l.grams === null ? `${num(l.qty_items)} × ${kes(l.unit_price_kes)}` : `${kes(l.unit_price_kes)} ${L(c, 'a kilo', 'kwa kilo')}`, value: kes(l.line_kes) })), total: kes(total), note: methodName(c, method) },
    sticker: 'sold', json: { sale_id: r.sale.id, total_kes: total, method, mpesa_status: r.sale.mpesa_status },
  });
}
const ownerOnly = (c: ToolCtx) => L(c, 'That is for the owner only.', 'Hiyo ni ya mwenye biashara tu.');
function money(d: FruitData, c: ToolCtx, p: Period, of?: string): ToolResult {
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
const findOrder = (d: FruitData, c: ToolCtx, code: string) => {
  const flat = (s: string) => s.toUpperCase().replace(/[^A-Z\d]/g, '');
  // People say the number and leave the phone's letter out; two phones can share a number.
  const same = d.orders.filter((x) => x.code.replace(/\D/g, '') === code.replace(/\D/g, ''));
  const o = same.find((x) => flat(x.code) === flat(code)) ?? (same.length === 1 ? same[0] : undefined);
  if (!o && same.length) throw new Ask(L(c, `Which one: ${same.map((x) => `${x.code}, ${d.customers.find((y) => y.id === x.customer_id)?.name ?? ''}`).join(' or ')}?`, `Ipi: ${same.map((x) => `${x.code}, ${d.customers.find((y) => y.id === x.customer_id)?.name ?? ''}`).join(' au ')}?`));
  if (!o || (!E.allOrders(c.actor) && o.rider_id !== c.actor.id)) throw new Ask(L(c, `I do not find order ${code}.`, `Simpati oda ${code}.`));
  return o;
};
const SPENT: Record<ExpenseCategory, [string, string]> = { transport: ['transport', 'usafiri'], market_fee: ['market fee', 'ushuru wa soko'], stall_rent: ['stall rent', 'kodi ya kibanda'], bags_cups: ['bags and cups', 'mifuko na vikombe'], water: ['water', 'maji'], ice: ['ice', 'barafu'], knives_boards: ['knives and boards', 'visu na mbao'], wages: ['wages', 'mishahara'], licence: ['licence', 'leseni'], scale: ['scale', 'mizani'], phone: ['airtime', 'simu'], other: ['other expenses', 'mengine'] };
const OWNER: Tool['who'] = ['owner'];
const STALL: Tool['who'] = ['owner', 'seller'];
const ALL: Tool['who'] = ['owner', 'seller', 'delivery'];

export const TOOLS: Record<string, Tool> = {
  record_sale: { about: 'Record a sale of pieces, heaps, kilos, cups or juice.', who: STALL, schema: { items: z.array(ITEM).min(1).max(40), method: METHOD, customer: name.optional(), said_kes: amount.optional().describe('The money the person said, to check against the prices'), unsure: z.boolean().optional().describe('Ask before writing: the words may not mean a sale') }, run: (d, a, c) => sell(d, c, a.items, a.method, a.customer ? customerOrNew(d, c, a.customer).id : null, { said: a.said_kes, unsure: a.unsure }) },
  record_busy_tally: { about: 'Record the counts of a busy hour as one sale per payment method.', who: STALL, schema: { items: z.array(ITEM).min(1).max(40), method: METHOD }, run: (d, a, c) => sell(d, c, a.items, a.method, null, { busy: true }) },
  undo_last_action: { about: 'Undo the last thing done: a sale, a purchase, spoilage, a count, cups, a debt, a payment, an expense, an order step or a price (sellers: their own, within 2 minutes).', who: STALL, schema: { what: z.enum(['any', 'sale']).default('any').describe('"sale": the last sale, whatever was done after it') }, run: (d, a, c) => { const r = E.undoLast(d, c.actor, { sale: a.what === 'sale' }); return say(r.data, L(c, `Undone: ${r.what[0]}.`, `Nimebatilisha: ${r.what[1]}.`)); } },
  void_sale: { about: 'Void a sale by its id, with the reason.', who: OWNER, schema: { sale_id: z.string().uuid(), reason: name }, run: (d, a, c) => {
    const s = d.sales.find((x) => x.id === a.sale_id);
    if (!c.confirmed) return confirm(d, L(c, `Void the sale of ${kes(s?.amount_kes ?? 0)}?`, `Nifute mauzo ya ${kes(s?.amount_kes ?? 0)}?`));
    return say(E.voidSale(d, c.actor, a.sale_id, a.reason), L(c, 'The sale is void and the fruit is back in stock.', 'Mauzo yamefutwa na matunda yamerudi stoo.'));
  } },
  get_today: { about: 'Money taken today: total, cash, M-Pesa, credit.', who: STALL, schema: { product: name.optional().describe('Only this fruit') }, run: (d, a, c) => money(d, c, 'today', a.product) },
  get_summary: { about: 'Money taken in a period.', who: STALL, schema: { period: PERIOD, product: name.optional().describe('Only this fruit') }, run: (d, a, c) => money(d, c, a.period, a.product) },
  record_purchase: { about: 'Record fruit bought. Sellers record counts; the owner adds prices. Without a count, an estimate is recorded.', who: STALL,
    schema: { supplier: name.optional(), lines: z.array(z.object({ product: name, packs: z.number().positive().max(10_000).optional().describe('How many crates, sacks, boxes or bunches; with pack "piece", the pieces, or the kilos of fruit sold by weight'), pack: z.enum(['crate', 'sack', 'box', 'bunch', 'piece']).default('crate'), qty: z.number().positive().max(100_000).optional().describe('Pieces counted in all, or kilos of fruit sold by weight'), grams: z.number().positive().max(10_000_000).optional().describe('Weighed in all'), cost_kes: amount.optional().describe('Paid for this line in all') })).min(1).max(30), transport_kes: z.number().int().nonnegative().optional(), fees_kes: z.number().int().nonnegative().optional(), method: METHOD },
    run: (d, a, c) => {
      const fruit = (l: { product_id: ID }) => d.products.find((p) => p.id === l.product_id) as Product;
      const lines: E.BuyLineInput[] = a.lines.map((l: any) => {
        const p = product(d, c, l.product);
        const next = a.lines.length === 1 ? { tool: 'record_purchase', args: a } : undefined;
        const loose = l.pack === 'piece' || (l.packs === undefined && (l.qty ?? l.grams) !== undefined);
        if (l.packs === undefined && l.qty === undefined && l.grams === undefined) askFor(p.stock_unit === 'gram' ? L(c, `How many kilos or boxes ${named(p, 2)} did you buy?`, `Umenunua kilo au boksi ngapi za ${p.name_sw.toLowerCase()}?`) : L(c, `How many ${named(p, 2)} did you buy, or how many crates?`, `Umenunua ${p.name_sw.toLowerCase()} ngapi, au kreti ngapi?`), next);
        if (!loose && l.packs % 1 && l.qty === undefined && l.grams === undefined) askFor(L(c, `How many ${named(p, 2).replace(/^of /, 'kilos of ')} were in it?`, p.stock_unit === 'gram' ? `Ilikuwa na kilo ngapi za ${p.name_sw.toLowerCase()}?` : `Ilikuwa na ${p.name_sw.toLowerCase()} ngapi?`));
        const qty = loose ? Math.max(1, inStock(c, p, l.qty ?? l.packs, l.grams)) : l.qty === undefined && l.grams === undefined ? null : Math.max(1, inStock(c, p, l.qty, l.grams));
        return { product_id: p.id, packs: loose ? 1 : Math.max(1, Math.round(l.packs ?? 1)), pack: loose ? 'piece' : l.pack, qty, cost_kes: l.cost_kes ?? null };
      });
      const total = sum(lines as Array<{ cost_kes: number | null }>, (l) => l.cost_kes ?? 0);
      const text = lines.map((l, k) => {
        const p = fruit(l);
        const weighed = p.stock_unit === 'piece' && a.lines[k].grams ? ` (${weight(a.lines[k].grams)})` : '';
        if (l.pack === 'piece') return amountOf(p, l.qty as number, c.lang) + weighed;
        const name = p.stock_unit === 'gram' ? p.name_en.toLowerCase() : named(p, 2);
        return L(c, `${packText(l.packs, l.pack, 'en')} of ${name}`, `${p.name_sw.toLowerCase()} ${packText(l.packs, l.pack, 'sw')}`) + (l.qty ? ` (${units(l.qty, p.stock_unit)})` : '');
      }).join(', ');
      if (big(c, total)) return confirm(d, L(c, `Record ${text} for ${kes(total)}?`, `Niandike ${text}, ${kes(total)}?`));
      const r = E.recordPurchase(d, c.actor, { supplier_id: a.supplier ? supplier(d, c, a.supplier).id : null, lines, transport_kes: a.transport_kes, fees_kes: a.fees_kes, method: a.method });
      const est = r.data.purchase_lines.filter((l) => l.purchase_id === r.purchase_id && l.estimated);
      const one = est.length === 1 ? fruit(est[0] as { product_id: ID }) : null;
      // One fruit: the number alone, in kilos for fruit kept by weight. Several: each with its name, or nobody can answer.
      const guess = one ? units((est[0] as { qty_received: number }).qty_received, one.stock_unit) : listOf(est.map((l) => amountOf(fruit(l), l.qty_received, c.lang)), c.lang);
      const b = r.data.batches.filter((x) => r.data.purchase_lines.some((l) => l.id === x.purchase_line_id && l.purchase_id === r.purchase_id));
      const costs = c.actor.role === 'owner' && total > 0;
      return say(r.data, L(c, `Recorded: ${text}${costs ? `, ${kes(total)}${a.transport_kes ? ` and transport ${kes(a.transport_kes)}` : ''}` : ''}.`, `Nimeandika: ${text}${costs ? `, ${kes(total)}${a.transport_kes ? ` na usafiri ${kes(a.transport_kes)}` : ''}` : ''}.`)
        + (est.length ? L(c, ` I used an estimate of ${guess}. ${one?.stock_unit === 'gram' ? 'How much did it weigh?' : 'How many did you count?'}`, ` Nimetumia makadirio ya ${guess}. ${one?.stock_unit === 'gram' ? 'Zilikuwa kilo ngapi?' : 'Umehesabu ngapi?'}`) : ''), {
        next: one ? { tool: 'count_received', args: { product: one.name_en }, near: (est[0] as { qty_received: number }).qty_received / (one.stock_unit === 'gram' ? 1000 : 1) } : undefined,
        card: { type: 'receipt', title: L(c, 'Bought', 'Manunuzi'), rows: b.map((x) => ({ label: pn(c, d.products.find((p) => p.id === x.product_id)), sub: `${show(d, x.product_id, x.qty_in)}${x.estimated ? L(c, ' (estimate)', ' (makadirio)') : ''}`, value: costs && x.unit_cost_kes_milli ? priceOf(d, c, x.product_id, x.unit_cost_kes_milli) : undefined })), total: costs ? kes(total) : undefined },
        sticker: 'full_crate', json: { purchase_id: r.purchase_id, estimated: est.length > 0 },
      });
    } },
  count_received: { about: 'The pieces counted in the last crate of a fruit: corrects an estimate and its cost per piece.', who: STALL, schema: { product: name, counted: z.number().positive().max(100_000).optional().describe('Pieces, or kilos for fruit sold by weight'), grams: z.number().positive().max(10_000_000).optional().describe('Weighed on the scale') }, run: (d, a, c) => {
    const p = product(d, c, a.product);
    const counted = inStock(c, p, a.counted, a.grams, { tool: 'count_received', args: { product: a.product } });
    const b = d.batches.filter((x) => x.product_id === p.id && x.purchase_line_id).sort((x, y) => y.received_at.localeCompare(x.received_at))[0];
    if (!b) return ask(d, L(c, `There is no purchase of ${p.name_en.toLowerCase()} to correct. What did you buy?`, `Hakuna manunuzi ya ${p.name_sw.toLowerCase()} ya kusahihisha. Umenunua nini?`));
    const data = E.countReceived(d, c.actor, b.id, counted);
    const cost = data.batches.find((x) => x.id === b.id)?.unit_cost_kes_milli;
    return say(data, L(c, `Counted: ${amountOf(p, counted, 'en')}${c.actor.role === 'owner' && cost ? `, ${priceOf(d, c, p.id, cost)}` : ''}.`, `Zimehesabiwa: ${p.name_sw} ${show(d, p.id, counted)}${c.actor.role === 'owner' && cost ? (p.stock_unit === 'gram' ? `, ${priceOf(d, c, p.id, cost)}` : `, moja ${kes(cost / 1000)}`) : ''}.`));
  } },
  get_price: { about: 'The prices of a fruit now, the lower ones included.', who: STALL, schema: { product: name }, run: (d, a, c) => {
    const p = product(d, c, a.product);
    const of = d.price_items.filter((x) => x.active && x.product_id === p.id);
    const rows = of.map((x) => { const low = lowered(d, x); return { label: tn(d, c, x), value: kes(low ? low.price : x.price_kes), sub: low ? L(c, `lower price, was ${kes(x.price_kes)}`, `imepunguzwa kutoka ${kes(x.price_kes)}`) : undefined }; });
    return say(d, rows.length ? `${rows.map((r) => `${r.label}: ${r.value}`).join(', ')}.` : L(c, `${p.name_en} has no price yet. Add one in Settings.`, `${p.name_sw} haina bei bado. Iongeze kwenye Mipangilio.`), { json: of.map((x) => ({ item: x.label, price_kes: x.price_kes, lower_kes: lowered(d, x)?.price })) });
  } },
  get_stock: { about: 'What is on hand, by fruit, with the days left of the oldest batch.', who: STALL, schema: { product: name.optional() }, run: (d, a, c) => {
    const ps = a.product ? [product(d, c, a.product)] : d.products.filter((p) => p.active && productOnHand(d, p.id) > 0);
    const rows = ps.map((p) => { const b = openBatches(d, p.id)[0]; const n = b ? Math.round((Date.parse(b.sell_by) - Date.parse(today(d, c))) / 86_400_000) : 0; return { label: pn(c, p), value: show(d, p.id, productOnHand(d, p.id)), sub: b ? (n < 0 ? L(c, 'past its day', 'siku imepita') : n === 0 ? L(c, 'sell today', 'uza leo') : L(c, `${plural(n, 'day')} left`, `siku ${n}`)) : L(c, 'finished', 'imeisha'), tone: (!b ? 'rot' : n <= 0 ? 'rot' : n <= 2 ? 'ripe' : 'leaf') as CardRow['tone'] }; });
    return say(d, rows.length ? rows.slice(0, 6).map((r) => `${r.label}: ${r.value}`).join(', ') + '.' : L(c, 'The stock is empty.', 'Stoo ni tupu.'), { card: { type: 'list', title: L(c, 'Stock', 'Stoo'), rows, go: 'stoo' }, json: ps.map((p) => ({ product: p.name_en, on_hand: productOnHand(d, p.id), unit: p.stock_unit })) });
  } },
  get_sell_today: { about: 'The fruit that must be sold first, with the markdown to offer.', who: STALL, schema: {}, run: (d, _a, c) => {
    const list = sellToday(d, today(d, c));
    // By the kilo, the price offered is the one the till will ask: to the nearest 5 shillings.
    const offer = (id: ID, milli: number) => priceOf(d, c, id, d.products.find((p) => p.id === id)?.stock_unit === 'gram' ? round5(milli) : milli);
    const rows = list.map((s) => ({ label: pn(c, d.products.find((p) => p.id === s.batch.product_id)), value: show(d, s.batch.product_id, s.units), sub: `${s.days < 0 ? L(c, 'past its day', 'siku imepita') : s.days === 0 ? L(c, 'today', 'leo') : L(c, `${plural(s.days, 'day')} left`, `siku ${s.days}`)}${s.advice ? L(c, ', mark down to ', ', punguza hadi ') + offer(s.batch.product_id, s.advice.unit_milli) : ''}`, tone: (s.days <= 0 ? 'rot' : 'ripe') as CardRow['tone'] }));
    return say(d, rows.length ? L(c, 'Sell first: ', 'Uza kwanza: ') + rows.slice(0, 5).map((r) => `${r.label} ${r.value}`).join(', ') + '.' : L(c, 'Everything is fresh. Nothing has to go today.', 'Yote ni mabichi. Hakuna cha kuharakisha leo.'), { card: rows.length ? { type: 'list', title: L(c, 'Sell today', 'Ya kuuza leo'), rows, go: 'stoo' } : undefined, sticker: rows.length ? 'sell_soon' : 'fresh' });
  } },
  record_spoilage: { about: 'Record spoiled fruit; the oldest batch is used first.', who: STALL, schema: { product: name, qty: z.number().positive().max(100_000).optional().describe('Pieces, or kilos for fruit sold by weight'), grams: z.number().positive().max(10_000_000).optional().describe('Weighed on the scale'), reason: z.enum(E.SPOIL_REASONS).default('imeoza'), kind: z.enum(['spoil', 'own_use', 'give']).default('spoil').describe('own_use: the stall ate it; give: given away') }, run: (d, a, c) => {
    const p = product(d, c, a.product);
    const qty = Math.max(1, inStock(c, p, a.qty, a.grams, { tool: 'record_spoilage', args: { product: a.product, reason: a.reason, kind: a.kind } }));
    const r = E.recordSpoilage(d, c.actor, { product_id: p.id, qty, reason: a.kind === 'spoil' ? a.reason : a.kind, kind: a.kind });
    const lost = c.actor.role === 'owner' && r.lost_kes !== null ? r.lost_kes : null;
    const en = { spoil: 'spoiled', own_use: 'for yourselves', give: 'given away' }[a.kind as 'spoil'];
    const sw = { spoil: 'zimeoza', own_use: 'mmekula wenyewe', give: 'zimegawiwa' }[a.kind as 'spoil'];
    return say(r.data, L(c, `Recorded: ${amountOf(p, qty, 'en')} ${en}${lost !== null ? `, ${a.kind === 'spoil' ? `${kes(lost)} lost` : `it cost you ${kes(lost)}`}` : ''}.`, `Nimeandika: ${p.name_sw} ${show(d, p.id, qty)} ${sw}${lost !== null ? `, ${a.kind === 'spoil' ? `${kes(lost)} zimepotea` : `ziligharimu ${kes(lost)}`}` : ''}.`), { json: { lost_kes: lost } });
  } },
  mark_down: { about: 'Lower the price of the oldest batch of a fruit, e.g. 2 for 20.', who: OWNER, schema: { product: name, qty: z.number().positive().default(1).describe('Pieces, or kilos for fruit sold by weight'), grams: z.number().positive().max(1_000_000).optional().describe('The price is for this weight'), price_kes: amount, from_day: day.optional() }, run: (d, a, c) => {
    const p = product(d, c, a.product);
    if (a.grams && p.stock_unit === 'piece' && !p.grams_per_piece_hint) return ask(d, L(c, `I count ${named(p, 2)} one by one. What is the price of one?`, `${p.name_sw} nazihesabu moja moja. Moja ni bei gani?`));
    const open = openBatches(d, p.id);
    const b = open.find((x) => businessDay(x.received_at, biz(d).business_day_start) === a.from_day) ?? open[0];
    if (!b) return ask(d, L(c, `There is no ${p.name_en.toLowerCase()} in stock.`, `Hakuna ${p.name_sw.toLowerCase()} stoo.`));
    // Not rounded to whole pieces: a kilo of oranges is 5.6 of them, and the kilo price must come out as it was said.
    const qty = p.stock_unit === 'gram' ? a.grams ?? a.qty * 1000 : a.grams ? a.grams / (p.grams_per_piece_hint as number) : a.qty;
    const price = L(c, ...(a.grams || p.stock_unit === 'gram' || qty !== 1 ? [`${a.grams ? weight(a.grams) : show(d, p.id, qty)} for ${kes(a.price_kes)}`, `${a.grams ? weight(a.grams) : show(d, p.id, qty)} kwa ${kes(a.price_kes)}`] as [string, string] : [`${kes(a.price_kes)} each`, `${kes(a.price_kes)} moja`] as [string, string]));
    const milli = Math.round((a.price_kes * 1000) / qty);
    const below = milli < (b.unit_cost_kes_milli ?? 0);
    if (below && !c.confirmed) return confirm(d, L(c, `That is below cost (${priceOf(d, c, p.id, b.unit_cost_kes_milli ?? 0)}). Mark the ${named(p, 2).replace(/^of /, '')} down to ${price}?`, `Hiyo ni chini ya gharama (${priceOf(d, c, p.id, b.unit_cost_kes_milli ?? 0)}). Nipunguze ${p.name_sw.toLowerCase()} ziwe ${price}?`));
    return say(E.markDown(d, c.actor, b.id, milli, true), L(c, `Marked down: ${show(d, p.id, onHand(d, b))} ${named(p, 2)} now sell at ${price}.`, `Bei imepunguzwa: ${p.name_sw} ${show(d, p.id, onHand(d, b))} sasa ni ${price}.`));
  } },
  make_cups: { about: 'Record cups or jugs prepared; the recipe takes the fruit from stock.', who: STALL, schema: { item: name, count: z.number().int().positive().max(2000) }, run: (d, a, c) => {
    const t = tile(d, c, { product: a.item, unit: 'cup' });
    return say(E.makeCups(d, c.actor, t.id, a.count).data, L(c, `Recorded: ${num(a.count)} × ${tn(d, c, t)} made. Their fruit has left the stock.`, `Nimeandika: ${tn(d, c, t)} ${num(a.count)} zimetengenezwa. Matunda yametolewa stoo.`));
  } },
  buying_plan: { about: 'What to buy for a day, in whole crates, with the budget.', who: STALL, schema: { date: day.optional() }, run: (d, a, c) => {
    const plan = buyingPlan(d, a.date ?? addDays(today(d, c), 1));
    const owner = c.actor.role === 'owner';
    const rows = plan.lines.map((l) => ({ label: pn(c, d.products.find((p) => p.id === l.product_id)), sub: bought(d, l, c.lang) + (Math.round(l.reserved) ? L(c, `, ${show(d, l.product_id, l.reserved)} for orders`, `, ${show(d, l.product_id, l.reserved)} za oda`) : ''), value: owner && l.cost_kes ? kes(l.cost_kes) : undefined }));
    return say(d, rows.length ? L(c, 'Buy: ', 'Nunua: ') + rows.slice(0, 6).map((r) => `${r.label} ${r.sub}`).join(', ') + (owner && plan.budget_kes ? L(c, `. About ${kes(plan.budget_kes)}.`, `. Karibu ${kes(plan.budget_kes)}.`) : '.') : L(c, 'The stock you have is enough.', 'Stoki uliyonayo inatosha.'), { card: rows.length ? { type: 'list', title: L(c, 'To buy', 'Ya kununua'), rows, total: owner && plan.budget_kes ? kes(plan.budget_kes) : undefined, go: 'nunua' } : undefined, json: owner ? plan : { day: plan.day, lines: plan.lines.map(({ cost_kes: _x, ...l }) => l) } });
  } },
  record_stock_count: { about: 'Record what was counted on the stall; the difference is worked out.', who: STALL, schema: { lines: z.array(z.object({ product: name, counted: z.number().nonnegative().max(100_000).optional().describe('Pieces, or kilos for fruit sold by weight'), grams: z.number().nonnegative().max(10_000_000).optional().describe('Weighed on the scale') })).min(1).max(60) }, run: (d, a, c) => {
    const r = E.recordCount(d, c.actor, a.lines.map((l: any) => { const p = product(d, c, l.product); return { product_id: p.id, counted: inStock(c, p, l.counted, l.grams, a.lines.length === 1 ? { tool: 'record_stock_count', args: a } : undefined) }; }));
    const count = r.data.stock_counts[r.data.stock_counts.length - 1] as FruitData['stock_counts'][number];
    const g = countAlarm(r.data, count);
    const gone = missingIn(d, count, c.lang);
    const money = c.actor.role === 'owner' && g.kes ? L(c, `, about ${kes(g.kes)}`, `, karibu ${kes(g.kes)}`) : '';
    const more = count.lines.filter((l) => l.counted > l.expected).map((l) => amountOf(d.products.find((p) => p.id === l.product_id) as Product, l.counted - l.expected, c.lang));
    return say(r.data, [L(c, 'Counted.', 'Zimehesabiwa.'), gone && L(c, `${gone} missing${money}.`, `${cap(gone)} hazipo${money}.`), more.length && L(c, `${listOf(more, 'en')} more than was written. Corrected.`, `${cap(listOf(more, 'sw'))} zaidi ya zilizoandikwa. Imerekebishwa.`), !gone && !more.length && L(c, 'The stock is right.', 'Stoki iko sawa.')].filter(Boolean).join(' '), { sticker: gone || more.length ? undefined : 'well_done' });
  } },
  create_order: { about: 'Create an order for a customer, a day and a time.', who: STALL, schema: { customer: name, items: z.array(ITEM).min(1).max(30), date: day, time: TIME.optional(), delivery: z.boolean().default(false), landmark: z.string().max(200).optional() }, run: (d, a, c) => {
    const cu = customerOrNew(d, c, a.customer);
    // No time said: the part of the day that is still to come.
    const window = a.time ?? windowsLeft(a.date, c.now)[0] ?? 'jioni';
    const when = `${dayWords(a.date, today(d, c), c.lang === 'sw')} ${windowWords(window, c.lang)}`;
    const r = E.createOrder(d, c.actor, { customer_id: cu.id, items: a.items.map((i: any) => { const t = tile(d, c, i); return { price_item_id: t.id, qty: i.qty ?? 1, ...(t.kind === 'weight' ? { grams: i.grams, money: i.money } : {}) }; }), scheduled_for: a.date, window, pickup: !a.delivery, landmark: a.landmark, placed_via: 'assistant' });
    return say(r.data, L(c, `Order ${r.order.code} for ${cu.name}: ${r.order.items.map((i) => lineText(d, i, 'en')).join(', ')}, ${kes(r.order.total_kes)}, ${when}.`, `Oda ${r.order.code} ya ${cu.name}: ${r.order.items.map((i) => lineText(d, i, 'sw')).join(', ')}, ${kes(r.order.total_kes)}, ${when}.`), { card: { type: 'receipt', title: r.order.code, rows: r.order.items.map((i) => ({ label: lineName(d, i, c.lang), sub: `${num(i.qty)} × ${kes(i.price_kes)}`, value: kes(i.qty * i.price_kes) })), total: kes(r.order.total_kes), note: cu.name, go: 'oda' }, json: { code: r.order.code, total_kes: r.order.total_kes } });
  } },
  list_orders: { about: 'Orders of a day, every order not paid, or one order by its code.', who: ALL, schema: { date: day.optional(), unpaid: z.boolean().optional(), code: name.optional() }, run: (d, a, c) => {
    if (a.code) {
      const o = findOrder(d, c, a.code);
      const who = d.customers.find((x) => x.id === o.customer_id)?.name ?? '';
      const [en, sw] = E.STATUS_NAMES[o.status];
      return say(d, L(c, `Order ${o.code}, ${who}: ${en}, ${o.payment_status === 'paid' ? 'paid' : 'not paid'}. ${kes(o.total_kes)}, ${dayWords(o.scheduled_for, today(d, c), false)} ${windowTime(o.window)}.`, `Oda ${o.code}, ${who}: ${sw}, ${o.payment_status === 'paid' ? 'imelipwa' : 'haijalipwa'}. ${kes(o.total_kes)}, ${dayWords(o.scheduled_for, today(d, c), true)} ${windowTime(o.window)}.`), { json: { code: o.code, status: o.status, payment: o.payment_status, total_kes: o.total_kes } });
    }
    const mine = (o: FruitData['orders'][number]) => E.allOrders(c.actor) || o.rider_id === c.actor.id;
    const list = (a.unpaid ? E.unpaidOrders(d) : d.orders.filter((o) => o.scheduled_for === (a.date ?? today(d, c)) && o.status !== 'cancelled')).filter(mine);
    const cn = (id: ID) => d.customers.find((x) => x.id === id)?.name ?? '';
    const total = sum(list, (o) => o.total_kes);
    return say(d, list.length ? L(c, `${plural(list.length, 'order')}${a.unpaid ? ' not paid' : ''}, ${kes(total)}.`, `Oda ${num(list.length)}${a.unpaid ? ' hazijalipwa' : ''}, ${kes(total)}.`) : a.unpaid ? L(c, 'Every order is paid.', 'Oda zote zimelipwa.') : L(c, 'There are no orders for that day.', 'Hakuna oda siku hiyo.'), { card: list.length ? { type: 'list', title: a.unpaid ? L(c, 'Not paid', 'Hazijalipwa') : L(c, 'Orders', 'Oda'), rows: list.slice(0, 12).map((o) => ({ label: cn(o.customer_id), sub: `${o.code}, ${dayWords(o.scheduled_for, today(d, c), c.lang === 'sw')} ${windowTime(o.window)}, ${E.STATUS_NAMES[o.status][c.lang === 'sw' ? 1 : 0]}`, value: kes(o.total_kes) })), total: kes(total), go: 'oda' } : undefined });
  } },
  update_order: { about: 'Change an order: packed, on_the_way, delivered, collected, cancelled, or paid.', who: ALL, schema: { code: name, status: z.enum(['packed', 'on_the_way', 'delivered', 'collected', 'cancelled']).optional(), paid: z.boolean().optional(), method: METHOD.optional() }, run: (d, a, c) => {
    const o = findOrder(d, c, a.code);
    if (a.status === 'cancelled' && !c.confirmed) return confirm(d, L(c, `Cancel order ${o.code}?`, `Nifute oda ${o.code}?`));
    let n = d;
    if (a.status) n = E.setOrderStatus(n, c.actor, o.id, a.status as OrderStatus);
    if (a.paid) n = E.payOrder(n, c.actor, o.id, a.method ?? 'cash');
    return say(n, L(c, `Order ${o.code}: ${[a.status && E.STATUS_NAMES[a.status as OrderStatus][0], a.paid ? `paid ${kes(o.total_kes)} ${methodName(c, a.method ?? 'cash')}` : ''].filter(Boolean).join(', ')}.`, `Oda ${o.code}: ${[a.status && E.STATUS_NAMES[a.status as OrderStatus][1], a.paid ? `imelipwa ${kes(o.total_kes)} ${methodName(c, a.method ?? 'cash')}` : ''].filter(Boolean).join(', ')}.`), { sticker: a.paid ? 'paid' : a.status === 'on_the_way' ? 'on_the_way' : undefined });
  } },
  find_customer: { about: 'Find a customer and what they owe.', who: STALL, schema: { query: name }, run: (d, a, c) => {
    const hit = findByName(d.customers, a.query, (x) => [x.name, x.nickname, x.phone]);
    const bal = balances(d.credit_ledger);
    const one = hit.length === 1 ? hit[0] as Customer : null;
    const owes = one ? bal.get(one.id) ?? 0 : 0;
    if (one) return say(d, owes > 0 ? L(c, `${one.name} owes ${kes(owes)}.`, `${one.name} anadaiwa ${kes(owes)}.`) : L(c, `${one.name} owes nothing.`, `${one.name} hadaiwi chochote.`), { json: [{ name: one.name, kind: one.kind, owes_kes: owes }] });
    return say(d, hit.length ? hit.slice(0, 5).map((x) => `${x.name}${(bal.get(x.id) ?? 0) > 0 ? ` (${kes(bal.get(x.id) ?? 0)})` : ''}`).join(', ') + '.' : L(c, `I do not find ${a.query}.`, `Simpati ${a.query}.`), { json: hit.slice(0, 5).map((x) => ({ name: x.name, kind: x.kind, owes_kes: bal.get(x.id) ?? 0 })) });
  } },
  add_customer: { about: 'Add a customer.', who: STALL, schema: { name, phone: z.string().max(20).optional(), landmark: z.string().max(200).optional() }, run: (d, a, c) => say(E.saveCustomer(d, c.actor, { name: a.name, phone: a.phone ?? '', landmark: a.landmark ?? '' }).data, L(c, `Added ${a.name}.`, `Nimemwongeza ${a.name}.`)) },
  add_debt: { about: 'Sell on credit (items) or write down an amount a customer owes.', who: STALL, schema: { customer: name, items: z.array(ITEM).max(20).optional(), amount_kes: amount.optional(), said_kes: amount.optional(), note: z.string().max(200).optional() }, run: (d, a, c) => {
    const cu = customerOrNew(d, c, a.customer);
    if (a.items?.length) return { ...sell(d, c, a.items, 'credit', cu.id, { said: a.said_kes }), sticker: undefined };
    if (!a.amount_kes) return ask(d, L(c, 'How much, or which fruit?', 'Kiasi gani, au matunda gani?'));
    if (big(c, a.amount_kes)) return confirm(d, L(c, `Write ${kes(a.amount_kes)} to ${cu.name}'s account?`, `Niandike deni la ${kes(a.amount_kes)} kwa ${cu.name}?`));
    let n;
    try { n = E.addDebt(d, c.actor, cu.id, a.amount_kes, a.note, c.confirmed); } catch (e) { if (e instanceof WriteError && e.code === 'over_limit') return confirm(d, `${E.wordsOf(e, c.lang)} ${L(c, 'Record it anyway?', 'Niandike hata hivyo?')}`); throw e; }
    return say(n, L(c, `${cu.name} now owes ${kes(balances(n.credit_ledger).get(cu.id) ?? 0)}.`, `${cu.name} sasa anadaiwa ${kes(balances(n.credit_ledger).get(cu.id) ?? 0)}.`));
  } },
  record_payment: { about: 'Record money a customer paid towards their balance.', who: STALL, schema: { customer: name, amount_kes: amount, method: z.enum(['cash', 'mpesa']).default('cash') }, run: (d, a, c) => {
    const cu = customer(d, c, a.customer);
    if (big(c, a.amount_kes)) return confirm(d, L(c, `Record ${kes(a.amount_kes)} from ${cu.name}?`, `Niandike ${kes(a.amount_kes)} kutoka kwa ${cu.name}?`));
    const n = E.recordPayment(d, c.actor, cu.id, a.amount_kes, a.method);
    const left = balances(n.credit_ledger).get(cu.id) ?? 0;
    return say(n, L(c, `${cu.name} paid ${kes(a.amount_kes)}, ${methodName(c, a.method)}. ${left > 0 ? `${kes(left)} is left.` : 'The debt is cleared.'}`, `${cu.name} amelipa ${kes(a.amount_kes)}, ${methodName(c, a.method)}. ${left > 0 ? `Limebaki ${kes(left)}.` : 'Deni limeisha.'}`), { sticker: left > 0 ? 'paid' : 'debt_cleared' });
  } },
  list_debtors: { about: 'Customers who owe money, most first.', who: OWNER, schema: { min_kes: z.number().nonnegative().default(0), older_than_days: z.number().int().nonnegative().default(0) }, run: (d, a, c) => {
    const list = debtors(d.customers, d.credit_ledger, today(d, c)).filter((x) => x.balance > a.min_kes && x.oldest_days >= a.older_than_days);
    const total = sum(list, (x) => x.balance);
    return say(d, list.length ? L(c, `${plural(list.length, 'customer')} ${list.length === 1 ? 'owes' : 'owe'} ${kes(total)}. ${list.slice(0, 3).map((x) => `${x.party.name} ${kes(x.balance)}`).join(', ')}.`, `Wateja ${num(list.length)} wanadaiwa ${kes(total)}. ${list.slice(0, 3).map((x) => `${x.party.name} ${kes(x.balance)}`).join(', ')}.`) : L(c, 'Nobody owes you more than that.', 'Hakuna anayedaiwa zaidi ya hapo.'), { card: list.length ? { type: 'list', title: L(c, 'Debts', 'Madeni'), rows: list.slice(0, 12).map((x) => ({ label: x.party.name, sub: L(c, `${x.oldest_days} days`, `siku ${x.oldest_days}`), value: kes(x.balance), tone: x.bucket === '30+' ? 'rot' : x.bucket === '8-30' ? 'ripe' : undefined })), total: kes(total), go: 'madeni' } : undefined, json: list.map((x) => ({ name: x.party.name, owes_kes: x.balance, days: x.oldest_days })) });
  } },
  draft_reminders: { about: 'Draft a reminder for each customer who owes; the owner approves each one before it is sent.', who: OWNER, schema: { customers: z.array(name).max(50).optional() }, run: (d, a, c) => {
    const only: Customer[] | undefined = a.customers?.map((q: string) => customer(d, c, q));
    const open = new Set(d.outbox.filter((o) => o.status === 'draft' && !o.deleted_at && o.purpose === 'reminder').map((o) => o.customer_id));
    const owing = debtors(d.customers, d.credit_ledger, today(d, c));
    const list = owing.filter((x) => x.party.phone && !open.has(x.party.id) && (!only || only.some((y) => y.id === x.party.id)));
    const n = list.reduce((acc, x) => E.draftMessage(acc, c.actor, { to_phone: x.party.phone, body: reminderText(x, biz(d), c.lang), purpose: 'reminder', customer_id: x.party.id }), d);
    const one = only?.length === 1 ? only[0] : undefined;
    if (one && !list.length) return say(d, !owing.some((x) => x.party.id === one.id) ? L(c, `${one.name} owes you nothing.`, `${one.name} hana deni.`) : open.has(one.id) ? L(c, `A reminder to ${one.name} is already waiting in Messages.`, `Ukumbusho wa ${one.name} tayari unasubiri kwenye Ujumbe.`) : L(c, `${one.name} has no phone number. Add it under Customers.`, `${one.name} hana nambari ya simu. Iongeze kwenye Wateja.`), { json: { drafted: 0 } });
    return say(n, one ? L(c, `The reminder to ${one.name} is ready. Read and send it in Messages.`, `Ukumbusho wa ${one.name} uko tayari. Usome na uutume kwenye Ujumbe.`)
      : list.length ? L(c, `${plural(list.length, 'reminder')} ${list.length === 1 ? 'is' : 'are'} ready. Read and send ${list.length === 1 ? 'it' : 'each one'} in Messages.`, list.length === 1 ? 'Ukumbusho 1 uko tayari. Usome na uutume kwenye Ujumbe.' : `Vikumbusho ${num(list.length)} viko tayari. Soma na utume kila kimoja kwenye Ujumbe.`)
        : L(c, 'There is nobody to remind.', 'Hakuna wa kukumbusha.'), { json: { drafted: list.length } });
  } },
  supplier_balance: { about: 'What the owner owes a supplier, or all of them.', who: OWNER, schema: { supplier: name.optional() }, run: (d, a, c) => {
    const bal = supplierBalances(d.supplier_ledger);
    if (a.supplier) { const s = supplier(d, c, a.supplier); return say(d, L(c, `You owe ${s.name} ${kes(bal.get(s.id) ?? 0)}.`, `${s.name} anakudai ${kes(bal.get(s.id) ?? 0)}.`), { json: { supplier: s.name, owed_kes: bal.get(s.id) ?? 0 } }); }
    const list = d.suppliers.map((s) => ({ s, b: bal.get(s.id) ?? 0 })).filter((x) => x.b > 0).sort((x, y) => y.b - x.b);
    return say(d, list.length ? L(c, `You owe ${kes(sum(list, (x) => x.b))}: ${list.map((x) => `${x.s.name} ${kes(x.b)}`).join(', ')}.`, `Unadaiwa ${kes(sum(list, (x) => x.b))}: ${list.map((x) => `${x.s.name} ${kes(x.b)}`).join(', ')}.`) : L(c, 'You owe no supplier.', 'Hudaiwi na msambazaji yeyote.'), { card: list.length ? { type: 'list', title: L(c, 'Suppliers', 'Wasambazaji'), rows: list.map((x) => ({ label: x.s.name, value: kes(x.b) })), go: 'wasambazaji' } : undefined });
  } },
  pay_supplier: { about: 'Record a payment to a supplier.', who: OWNER, schema: { supplier: name, amount_kes: amount, method: z.enum(['cash', 'mpesa']).default('cash') }, run: (d, a, c) => {
    const s = supplier(d, c, a.supplier);
    if (big(c, a.amount_kes)) return confirm(d, L(c, `Record ${kes(a.amount_kes)} paid to ${s.name}?`, `Niandike ${kes(a.amount_kes)} kwa ${s.name}?`));
    const n = E.paySupplier(d, c.actor, s.id, a.amount_kes, a.method);
    return say(n, L(c, `Paid ${s.name} ${kes(a.amount_kes)}. You owe ${kes(supplierBalances(n.supplier_ledger).get(s.id) ?? 0)}.`, `${s.name} amelipwa ${kes(a.amount_kes)}. Limebaki ${kes(supplierBalances(n.supplier_ledger).get(s.id) ?? 0)}.`));
  } },
  record_expense: { about: 'Record an expense.', who: OWNER, schema: { category: z.enum(['transport', 'market_fee', 'stall_rent', 'bags_cups', 'water', 'ice', 'knives_boards', 'wages', 'licence', 'scale', 'phone', 'other']), amount_kes: amount, note: z.string().max(300).optional() }, run: (d, a, c) => {
    if (big(c, a.amount_kes)) return confirm(d, L(c, `Record an expense of ${kes(a.amount_kes)}?`, `Niandike matumizi ya ${kes(a.amount_kes)}?`));
    return say(E.recordExpense(d, c.actor, { category: a.category, amount_kes: a.amount_kes, description: a.note }), L(c, `Recorded: ${SPENT[a.category as ExpenseCategory][0]}, ${kes(a.amount_kes)}.`, `Nimeandika matumizi: ${SPENT[a.category as ExpenseCategory][1]}, ${kes(a.amount_kes)}.`));
  } },
  get_report: { about: 'Sales, costs and profit for a period.', who: OWNER, schema: { period: PERIOD }, run: (d, a, c) => {
    const { from, to } = periodDays(a.period, today(d, c));
    const r = report(d, from, to);
    // A count can also find more fruit than was written: then nothing was lost.
    const more = r.cost_lost < 0;
    return say(d, L(c, `${periodName(c, a.period)}: sales ${kes(r.revenue)}, fruit ${kes(r.cost_sold)}, ${more ? `${kes(-r.cost_lost)} of fruit found at the count` : `lost ${kes(r.cost_lost)}`}, expenses ${kes(r.expenses)}. Profit ${kes(r.profit)}.`, `${periodName(c, a.period)}: mauzo ${kes(r.revenue)}, matunda ${kes(r.cost_sold)}, ${more ? `matunda ya ${kes(-r.cost_lost)} yamepatikana kwenye hesabu` : `upotevu ${kes(r.cost_lost)}`}, matumizi ${kes(r.expenses)}. Faida ${kes(r.profit)}.`), {
      card: { type: 'stats', title: periodName(c, a.period), total: kes(r.profit), note: L(c, 'Profit', 'Faida'), rows: [{ label: L(c, 'Sales', 'Mauzo'), value: kes(r.revenue) }, { label: L(c, 'Cost of fruit', 'Gharama ya matunda'), value: kes(-r.cost_sold) }, { label: more ? L(c, 'Found at the count', 'Yaliyopatikana') : L(c, 'Lost fruit', 'Yaliyopotea'), value: kes(-r.cost_lost), tone: more ? 'leaf' : 'rot' }, { label: L(c, 'Expenses', 'Matumizi'), value: kes(-r.expenses) }], go: 'ripoti' }, json: { revenue_kes: r.revenue, cost_of_fruit_kes: r.cost_sold, lost_kes: r.cost_lost, expenses_kes: r.expenses, profit_kes: r.profit },
    });
  } },
  get_margins: { about: 'Which fruit earns the most in a period.', who: OWNER, schema: { period: PERIOD }, run: (d, a, c) => {
    const { from, to } = periodDays(a.period, today(d, c));
    const ps = report(d, from, to).products.filter((p) => p.revenue > 0);
    const top = ps[0];
    return say(d, top ? L(c, `Most profit: ${pn(c, d.products.find((p) => p.id === top.product_id))}, ${kes(top.margin)} (${top.margin_pct}%).`, `${pn(c, d.products.find((p) => p.id === top.product_id))} inaleta faida zaidi: ${kes(top.margin)} (${top.margin_pct}%).`) : L(c, 'There are no sales in that time.', 'Hakuna mauzo kipindi hicho.'), { card: top ? { type: 'list', title: L(c, 'Profit by fruit', 'Faida kwa tunda'), rows: ps.slice(0, 8).map((p) => ({ label: pn(c, d.products.find((x) => x.id === p.product_id)), sub: `${p.margin_pct}%`, value: kes(p.margin), tone: p.margin < 0 ? 'rot' : 'leaf' })), go: 'ripoti' } : undefined, json: ps.map((p) => ({ product: d.products.find((x) => x.id === p.product_id)?.name_en, margin_kes: p.margin, margin_pct: p.margin_pct })) });
  } },
  get_spoilage: { about: 'What spoiled in a period, in units and shillings.', who: OWNER, schema: { period: PERIOD }, run: (d, a, c) => {
    const { from, to } = periodDays(a.period, today(d, c));
    const r = report(d, from, to);
    const ps = r.products.filter((p) => p.spoiled > 0).sort((x, y) => y.spoiled_kes - x.spoiled_kes);
    const top = ps[0];
    return say(d, top ? L(c, `Spoiled: ${kes(r.spoiled_kes)}. Most of it: ${pn(c, d.products.find((p) => p.id === top.product_id))}, ${show(d, top.product_id, top.spoiled)}, ${kes(top.spoiled_kes)}.`, `Zilizooza: ${kes(r.spoiled_kes)}. ${pn(c, d.products.find((p) => p.id === top.product_id))} ndiyo zaidi: ${show(d, top.product_id, top.spoiled)}, ${kes(top.spoiled_kes)}.`) : L(c, 'Nothing spoiled in that time.', 'Hakuna kilichooza kipindi hicho.'), { card: top ? { type: 'list', title: L(c, 'Spoiled', 'Upotevu'), rows: ps.slice(0, 8).map((p) => ({ label: pn(c, d.products.find((x) => x.id === p.product_id)), sub: `${show(d, p.product_id, p.spoiled)}, ${p.spoil_pct}%`, value: kes(p.spoiled_kes), tone: 'rot' })), total: kes(r.spoiled_kes), go: 'upotevu' } : undefined, sticker: top ? undefined : 'no_waste' });
  } },
  get_cash_check: { about: 'Expected and counted cash of a day.', who: OWNER, schema: { date: day.optional(), staff: name.optional() }, run: (d, a, c) => {
    const k = a.date ?? today(d, c);
    const st = a.staff ? person(c, d.staff, a.staff, (x) => [x.name], ['person', 'Mfanyakazi']) : null;
    const cs = d.cash_sessions.filter((x) => x.day === k && x.status === 'closed' && (!st || x.staff_id === st.id));
    if (!cs.length) { const m = dayMoney(d, k, st?.id ?? null); return say(d, L(c, `Not closed yet. The box should hold ${kes(m.cashSales + m.cashPayments - m.payouts)} plus the float.`, `Bado haijafungwa. Kasha liwe na ${kes(m.cashSales + m.cashPayments - m.payouts)} pamoja na chenji ya kuanzia.`)); }
    const v = sum(cs, (x) => x.variance_kes);
    // A person who closed twice counted the same box twice: their last count stands, their differences add up.
    const counted = sum([...new Map(cs.map((x) => [x.staff_id, x])).values()], (x) => x.counted_cash_kes);
    return say(d, L(c, `Expected ${kes(counted - v)}, counted ${kes(counted)}: ${v === 0 ? 'right' : `${v > 0 ? 'over' : 'short'} by ${kes(Math.abs(v))}`}.`, `Ilitarajiwa ${kes(counted - v)}, imehesabiwa ${kes(counted)}: ${v === 0 ? 'iko sawa' : `${v > 0 ? 'imezidi' : 'imepungua'} ${kes(Math.abs(v))}`}.`));
  } },
  reconcile_list: { about: 'M-Pesa payments that are not matched, with a suggestion for each.', who: OWNER, schema: {}, run: (d, _a, c) => {
    const list = d.mpesa_txns.filter((t) => t.status === 'unmatched' || t.status === 'suspicious');
    return say(d, list.length ? L(c, `${plural(list.length, 'payment')} to match, ${kes(sum(list, (t) => t.amount_kes))}.`, `Malipo ${num(list.length)} ya kulinganisha, ${kes(sum(list, (t) => t.amount_kes))}.`) : L(c, 'Every M-Pesa payment is matched.', 'Malipo yote ya M-Pesa yamelinganishwa.'), { card: list.length ? { type: 'list', title: 'M-Pesa', rows: list.slice(0, 10).map((t) => ({ label: t.payer_name || t.provider_tx_id, sub: t.provider_tx_id, value: kes(t.amount_kes), tone: t.status === 'suspicious' ? 'rot' : undefined })), go: 'mpesa' } : undefined, json: list.map((t) => ({ code: t.provider_tx_id, amount_kes: t.amount_kes, payer: t.payer_name, suggestion: E.suggest(d, t.id) })) });
  } },
  match_payment: { about: 'Match an M-Pesa payment to an order code or a customer.', who: OWNER, schema: { code: name, order: name.optional(), customer: name.optional() }, run: (d, a, c) => {
    const t = d.mpesa_txns.find((x) => x.provider_tx_id === a.code.toUpperCase());
    if (!t) return ask(d, L(c, `I do not find payment ${a.code}.`, `Simpati malipo ${a.code}.`));
    const m = a.order ? { type: 'order' as const, id: findOrder(d, c, a.order).id } : a.customer ? { type: 'debt' as const, id: customer(d, c, a.customer).id } : null;
    const s = m ? { ...m, confidence: 1, why: 'person' } : E.suggest(d, t.id);
    if (s.type === 'none') return ask(d, L(c, 'Which order or customer is it for?', 'Ni ya oda au mteja gani?'));
    return say(E.applyMatch(d, c.actor, t.id, s), L(c, `${t.provider_tx_id} is matched, ${kes(t.amount_kes)}.`, `${t.provider_tx_id} imelinganishwa, ${kes(t.amount_kes)}.`), { sticker: 'paid' });
  } },
  compliance_status: { about: 'Licences, the scale stamp and food certificates, with due dates.', who: OWNER, schema: { kind: z.enum(['scale_stamp', 'food_certificate', 'business_permit', 'market_licence', 'stall_rent', 'hygiene_check', 'price_board']).optional() }, run: (d, a, c) => {
    const list = dueList(d.compliance_items, today(d, c)).filter((x) => !a.kind || x.item.kind === a.kind);
    const nm = (k: ComplianceKind) => COMPLIANCE_NAMES[k][c.lang === 'sw' ? 1 : 0];
    const f = list[0];
    const date = (x: string) => dayWords(x, today(d, c), c.lang === 'sw');
    return say(d, f ? L(c, `${nm(f.item.kind)}: ${f.days_left < 0 ? `${plural(-f.days_left, 'day')} late` : f.days_left === 0 ? 'due today' : `due on ${date(f.item.next_due_on)}, in ${plural(f.days_left, 'day')}`}.`, `${nm(f.item.kind)}: ${f.days_left < 0 ? `imepita siku ${num(-f.days_left)}` : `inaisha ${date(f.item.next_due_on)}, siku ${num(f.days_left)} zimebaki`}.`) : L(c, 'Nothing is recorded yet. Add it in Licences.', 'Hakuna kilichoandikwa. Iongeze kwenye Leseni.'), { card: list.length > 1 ? { type: 'list', title: L(c, 'Licences', 'Leseni'), rows: list.map((x) => ({ label: nm(x.item.kind), value: date(x.item.next_due_on), tone: x.state === 'overdue' ? 'rot' : x.state === 'ok' ? 'leaf' : 'ripe' })), go: 'leseni' } : undefined });
  } },
  mark_compliance_done: { about: 'Record that a licence, stamp or check was done.', who: OWNER, schema: { kind: z.enum(['scale_stamp', 'food_certificate', 'business_permit', 'market_licence', 'stall_rent', 'hygiene_check', 'price_board']), date: day.optional(), note: z.string().max(200).optional() }, run: (d, a, c) => {
    const i = dueList(d.compliance_items, today(d, c)).find((x) => x.item.kind === a.kind);
    if (!i) return ask(d, L(c, 'That one is not on your list. Add it in Licences.', 'Hiyo haipo kwenye orodha. Iongeze kwenye Leseni.'));
    const n = E.markCompliance(d, c.actor, i.item.id, a.date ?? today(d, c), a.note);
    const next = dayWords(n.compliance_items.find((x) => x.id === i.item.id)?.next_due_on as string, today(d, c), c.lang === 'sw');
    return say(n, L(c, `Done. Next on ${next}.`, `Tayari. Inayofuata ${next}.`), { sticker: 'well_done' });
  } },
  set_price: { about: 'Change the price of an item.', who: OWNER, schema: { item: name, unit: UNIT.optional(), price_kes: amount }, run: (d, a, c) => {
    const t = tile(d, c, { product: a.item, unit: a.unit });
    if (!c.confirmed) return confirm(d, L(c, `Change ${tn(d, c, t)} from ${kes(t.price_kes)} to ${kes(a.price_kes)}?`, `Nibadilishe ${tn(d, c, t)} kutoka ${kes(t.price_kes)} hadi ${kes(a.price_kes)}?`));
    return say(E.savePriceItem(d, c.actor, { id: t.id, price_kes: a.price_kes }).data, L(c, `${tn(d, c, t)} is now ${kes(a.price_kes)}.`, `${tn(d, c, t)} sasa ni ${kes(a.price_kes)}.`));
  } },
  get_alerts: { about: 'What needs attention now, worst first.', who: STALL, schema: {}, run: (d, _a, c) => { const list = alerts(d, c.now, c.lang, c.actor.role === 'owner'); return say(d, list.length ? list.slice(0, 4).map((x) => x.title).join('. ') + '.' : L(c, 'Nothing needs your attention.', 'Kila kitu kiko sawa.'), { json: list }); } },
  search: { about: 'Search fruit, customers, suppliers and orders.', who: STALL, schema: { text: name }, run: (d, a, c) => {
    const hits = [...findByName(d.products, a.text, (p) => wordsFor(p)).map((p) => ({ type: L(c, 'fruit', 'tunda'), name: pn(c, p) })), ...findByName(d.customers, a.text, (x) => [x.name, x.nickname]).map((x) => ({ type: L(c, 'customer', 'mteja'), name: x.name })), ...(c.actor.role === 'owner' ? findByName(d.suppliers, a.text, (x) => [x.name]).map((x) => ({ type: L(c, 'supplier', 'msambazaji'), name: x.name })) : []), ...d.orders.filter((o) => o.code.toLowerCase().includes(a.text.toLowerCase())).map((o) => ({ type: L(c, 'order', 'oda'), name: o.code }))];
    return say(d, hits.length ? hits.slice(0, 8).map((h) => `${h.name} (${h.type})`).join(', ') + '.' : L(c, 'Nothing found.', 'Hakuna kilichopatikana.'), { json: hits.slice(0, 20) });
  } },
  send_sticker: { about: `Show one sticker in the chat after the answer, only when it fits. One of: ${Object.keys(STICKERS).join(', ')}.`, who: ALL, schema: { sticker: z.enum(Object.keys(STICKERS) as [StickerId, ...StickerId[]]) }, run: (d, a) => say(d, '', { sticker: isSticker(a.sticker) ? a.sticker : undefined }) },
};
export const toolsFor = (role: 'owner' | 'seller' | 'delivery'): string[] => Object.keys(TOOLS).filter((k) => (TOOLS[k] as Tool).who.includes(role));

/** What a person must be allowed to do before a tool reads for them. The tools that write are checked in the engine. */
const READS: Record<string, Action[]> = { get_today: ['see_money'], get_summary: ['see_money'], get_stock: ['stock'], get_sell_today: ['stock', 'sell'], buying_plan: ['buy'], list_orders: ['orders', 'orders_own'], find_customer: ['customers', 'debt_record', 'debt_pay'] };
/** What a call still lacks, asked in a few words. */
const missing = (c: ToolCtx, field: string): string => {
  if (field === 'customer') return L(c, 'Which customer?', 'Mteja gani?');
  if (field === 'supplier') return L(c, 'Which supplier?', 'Msambazaji gani?');
  if (field === 'product' || field === 'item') return L(c, 'Which fruit?', 'Tunda gani?');
  if (field === 'amount_kes' || field === 'price_kes') return L(c, 'How many shillings?', 'Shilingi ngapi?');
  return L(c, 'I need a little more. What exactly?', 'Naomba maelezo zaidi kidogo. Nini hasa?');
};
/** Run one tool: validates, checks the role, and never throws. `ok` is false when nothing was written. */
export function runTool(d: FruitData, tool: string, args: unknown, c: ToolCtx): ToolResult {
  const t = Object.prototype.hasOwnProperty.call(TOOLS, tool) ? TOOLS[tool] : undefined;
  if (!t) return { ok: false, data: d, text: L(c, 'I cannot do that yet.', 'Siwezi kufanya hivyo bado.') };
  if (!t.who.includes(c.actor.role)) return { ok: false, data: d, text: ownerOnly(c) };
  if (READS[tool] && !READS[tool].some((x) => canUser({ role: c.actor.role, permissions: c.actor.permissions ?? {}, active: true }, x))) return { ok: false, data: d, text: ownerOnly(c) };
  const parsed = z.object(t.schema).safeParse(args ?? {});
  if (!parsed.success) return { ok: false, data: d, ask: true, text: missing(c, String(parsed.error.issues[0]?.path[0] ?? '')), json: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
  try {
    // One moment for every row of this action, so an undo takes all of it back.
    return t.run(d, parsed.data, { ...c, actor: { ...c.actor, now: c.now.toISOString() } });
  } catch (e) {
    if (e instanceof NewCustomer) {
      const amount = (parsed.data as { amount_kes?: number }).amount_kes;
      if (!c.confirmed) return confirm(d, L(c, `I do not find ${e.who}. Shall I add them as a new customer and write this${amount ? `, ${kes(amount)}` : ''}?`, `Simpati ${e.who}. Nimwongeze kama mteja mpya na niandike hii${amount ? `, ${kes(amount)}` : ''}?`));
      try { return runTool(E.saveCustomer(d, { ...c.actor, now: c.now.toISOString() }, { name: e.who }).data, tool, args, c); } catch (x) { if (x instanceof WriteError) return { ok: false, data: d, text: E.wordsOf(x, c.lang) }; throw x; }
    }
    if (e instanceof Ask) return { ok: false, data: d, text: e.message, ask: true, next: e.next };
    if (e instanceof WriteError) return { ok: false, data: d, text: E.wordsOf(e, c.lang) };
    throw e;
  }
}
