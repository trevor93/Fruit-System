// The offline assistant's parser (sections 7.13, 9.4 and 9.7): English, Kiswahili or Sheng → the same tool call the live
// assistant makes. It only reads words; tools.ts finds the fruit, the customer and the price in the book.
import { CATALOGUE } from './catalogue';
import { addDays, businessDay } from './money';
import { findNumbers, tokenize, type NumHit } from './swnum';
import { dayOffset, parseTimeOfDay } from './swtime';
import type { ExpenseCategory, ItemKind, Lang, Pack, PayMethod } from './types';

export interface ToolCall { tool: string; args: Record<string, unknown> }
export interface Parsed { call: ToolCall; lang: Lang }
export interface SpokenItem { product: string; unit?: ItemKind; pack?: Pack; qty?: number; grams?: number; money?: number; each_kes?: number }
export interface Vocab { name: string; words: string[] }
export const BASE_VOCAB: Vocab[] = CATALOGUE.map((c) => ({ name: c.name_en, words: c.words }));

const SW_HINT = /\b(ya|za|la|wa|na|kwa|vya|leo|jana|kesho|deni|bei|nani|nini|weka|andika|tumeuza|nimeuza|nimenunua|tumenunua|fungu|kreti|nusu|robo|embe|ndizi|parachichi|machungwa|zabibu|imeoza|zimeoza|amelipa|ripoti|habari|funga|siku|matumizi|upotevu|uza|punguza|ngapi|lini|mwezi|wiki|wote|soko|asante|mambo|niaje|sasa)\b/i;
export const detectLang = (t: string): Lang => (SW_HINT.test(t) ? 'sw' : 'en');

const UNIT: Array<[RegExp, ItemKind]> = [
  [/^(fungu|mafungu|heaps?|piles?)$/, 'heap'], [/^(kilo|kilos|kg|kgs|kilogram|kilograms)$/, 'weight'], [/^(kikombe|vikombe|cups?)$/, 'cup'],
  [/^(jagi|majagi|jugs?|glasi|glass|glasses|juisi|juice|juices)$/, 'juice'], [/^(sahani|platters?|plates?)$/, 'platter'], [/^(kipande|vipande|pieces?|pcs)$/, 'piece'],
];
const PACK: Array<[RegExp, Pack]> = [[/^(kreti|makreti|crates?)$/, 'crate'], [/^(gunia|magunia|sacks?|bags?)$/, 'sack'], [/^(boksi|maboksi|box|boxes|cartons?|katoni)$/, 'box'], [/^(mkungu|mikungu|bunch|bunches)$/, 'bunch']];
const pick = <T>(table: Array<[RegExp, T]>, w: string): T | undefined => table.find(([re]) => re.test(w))?.[1];
const OF = new Set(['ya', 'za', 'la', 'wa', 'vya', 'cha', 'of', 'a', 'the']);

export function payMethod(t: string): PayMethod {
  if (/m-?\s?pesa|\btill\b|lipa na/i.test(t)) return 'mpesa';
  return /\b(deni|credit|mkopo)\b/i.test(t) ? 'credit' : 'cash';
}
function productAt(tokens: string[], i: number, vocab: Vocab[]): { name: string; end: number } | null {
  let best: { name: string; end: number } | null = null;
  for (const v of vocab) for (const w of v.words) {
    const ws = w.split(' ');
    if (ws.every((x, k) => tokens[i + k] === x) && (!best || i + ws.length > best.end)) best = { name: v.name, end: i + ws.length };
  }
  return best;
}

/** "fungu tatu za embe" → 3 heaps of mango; "nusu kilo ya zabibu" → 500 g; "zabibu ya mia moja" → KSh 100 of grapes. */
export function parseItems(text: string, vocab: Vocab[] = BASE_VOCAB): SpokenItem[] {
  const out: SpokenItem[] = [];
  const marked = text.replace(/,(?!\d{3})/g, ' | ');
  const all = tokenize(marked);
  const spans = findNumbers(marked);
  const inNumber = (i: number) => spans.some((n) => i > n.start && i < n.end);
  // Cut at commas and at every "na / and" that is not inside a number or before "nusu".
  const cuts = [-1, ...all.map((w, i) => (w === '|' || ((w === 'na' || w === 'and' || w === 'plus') && !inNumber(i) && !/^(nusu|robo|half)$/.test(all[i + 1] ?? '')) ? i : -2)).filter((i) => i >= 0), all.length];
  for (let c = 0; c < cuts.length - 1; c++) {
    const toks = all.slice((cuts[c] as number) + 1, cuts[c + 1]);
    const nums = findNumbers(toks.join(' '));
    let prod: { name: string; start: number; end: number } | null = null;
    let unit: ItemKind | undefined;
    let pack: Pack | undefined;
    let unitAt = -1;
    toks.forEach((w, i) => {
      if (!prod) { const p = productAt(toks, i, vocab); if (p) prod = { name: p.name, start: i, end: p.end }; }
      const u = pick(UNIT, w);
      // "Passion juice cup" and "vikombe vya juisi": the first unit word is the one that is counted.
      if (u && !unit) { unit = u; unitAt = i; }
      const k = pick(PACK, w);
      if (k && !pack) { pack = k; unitAt = i; }
    });
    const p = prod as { name: string; start: number; end: number } | null;
    const made = unit === 'cup' || unit === 'juice' || unit === 'platter';
    if (!p && !made) continue;
    const used = new Set<NumHit>();
    const kwa = toks.findIndex((w) => w === 'kwa' || w === 'for' || w === '@');
    const count = nums.find((n) => (kwa < 0 || n.start < kwa) && (unitAt >= 0 ? n.start === unitAt + 1 || n.end === unitAt || (made && n.end <= unitAt) : p && (n.start === p.end || n.end === p.start || (n.end === p.start - 1 && OF.has(toks[p.start - 1] ?? '')))));
    if (count) used.add(count);
    const item: SpokenItem = { product: p?.name ?? '' };
    if (made && !p) item.product = nameOfMade(toks, unitAt);
    if (unit) item.unit = unit;
    if (pack) item.pack = pack;
    // "half a kilo", "kilo moja na nusu", "robo kilo"
    const half = toks.some((w) => w === 'nusu' || w === 'half');
    const quarter = toks.some((w) => w === 'robo' || w === 'quarter');
    if (unit === 'weight' || half || quarter) {
      item.unit = 'weight';
      const kilos = (count?.value ?? (half || quarter ? 0 : 1)) + (half ? 0.5 : quarter ? 0.25 : 0);
      item.grams = Math.round(kilos * 1000);
    } else {
      const money = p && nums.find((n) => !used.has(n) && n.start === p.end + 1 && ['ya', 'za', 'la', 'worth', 'for'].includes(toks[p.end] ?? ''));
      if (money && !count && !unit && !pack) item.money = money.value;
      else {
        // "fungu mbili za hamsini za embe": the heaps that cost 50.
        const each = unit === 'heap' && nums.find((n) => !used.has(n) && OF.has(toks[n.start - 1] ?? '') && n.value >= 10);
        if (each) item.each_kes = each.value;
        item.qty = count?.value ?? 1;
      }
    }
    out.push(item);
  }
  return out;
}
const nameOfMade = (toks: string[], unitAt: number): string => {
  const rest = toks.slice(unitAt).join(' ');
  if (/saladi|salad|mchanganyiko|mix/.test(rest)) return 'salad';
  if (/juisi|juice/.test(rest)) return 'juice';
  return /sahani|platter|plate/.test(rest) ? 'platter' : 'cup';
};

const STOP = /^(kesho|leo|jana|saa|asubuhi|mchana|jioni|usiku|cash|m-?pesa|mpesa|tomorrow|today|yesterday|at|on|kwa|for|amelipa|paid|fungu|mafungu|kilo|nusu|robo|kreti|kikombe|vikombe|sahani|heaps?|kg|half|pesa|ngapi|how|much|,)$/i;
const title = (s: string) => s.split(/\s+/).filter(Boolean).map((w, i) => (i > 0 && /^(ya|wa|la|of|na)$/i.test(w) ? w.toLowerCase() : (w[0] ?? '').toUpperCase() + w.slice(1).toLowerCase())).join(' ');
function nameAfter(text: string, lead: RegExp, vocab: Vocab[]): string | null {
  const m = text.match(lead);
  if (!m) return null;
  const out: string[] = [];
  for (const w of text.slice((m.index ?? 0) + m[0].length).replace(/[?.!]/g, ' ').trim().split(/\s+/)) {
    const clean = w.replace(/,$/, '');
    if (!clean || STOP.test(clean) || findNumbers(clean).length || productAt([clean.toLowerCase()], 0, vocab)) break;
    out.push(clean);
    if (w.endsWith(',') || out.length >= 5) break;
  }
  return out.length ? title(out.join(' ').replace(/^(ofisi|office)\s+(ya|of)\s+/i, '')) : null;
}
function nameBefore(text: string, verb: RegExp): string | null {
  const m = text.match(verb);
  if (!m?.index) return null;
  const words = text.slice(0, m.index).replace(/^(andika|record|weka)\s+/i, '').trim();
  return words ? title(words) : null;
}
function periodOf(t: string, other: 'today' | 'week' = 'today'): string {
  if (/\b(mwezi|month)\b/.test(t)) return 'month';
  if (/\b(wiki|week)\b/.test(t)) return 'week';
  if (/\b(jana|yesterday)\b/.test(t)) return 'yesterday';
  return /\b(leo|today)\b/.test(t) ? 'today' : other;
}
const EXPENSES: Array<[RegExp, ExpenseCategory]> = [
  [/ushuru|market fee|council|kanjo/, 'market_fee'], [/usafiri|transport|fare|nauli|boda/, 'transport'], [/kodi|rent/, 'stall_rent'], [/mifuko|vikombe|bags?|cups?/, 'bags_cups'],
  [/barafu|\bice\b/, 'ice'], [/kisu|visu|knife|knives|mbao za|board/, 'knives_boards'], [/mshahara|mishahara|wages|salary|malipo ya/, 'wages'], [/leseni|licen[cs]e|permit|kibali/, 'licence'],
  [/mizani|scale/, 'scale'], [/simu|airtime|data|bundles|phone/, 'phone'], [/\bmaji\b|\bwater\b/, 'water'],
];
const REASONS: Array<[RegExp, string]> = [[/pasuka|burst|cracked|split/, 'imepasuka'], [/liwa|wadudu|insects?|eaten|pests?/, 'imeliwa'], [/anguka|fell|dropped|bruised/, 'imeanguka']];

export function parseIntent(input: string, opts: { now?: Date; vocab?: Vocab[]; hours?: { open: string; close: string } } = {}): Parsed {
  const text = input.trim();
  const t = text.toLowerCase().replace(/\s+/g, ' ');
  const vocab = opts.vocab ?? BASE_VOCAB;
  const lang = detectLang(t);
  const now = opts.now ?? new Date();
  const nums = findNumbers(t);
  const last = nums[nums.length - 1];
  const call = (tool: string, args: Record<string, unknown> = {}): Parsed => ({ call: { tool, args }, lang });
  const items = () => parseItems(t, vocab);
  const question = /\?|\b(ngapi|nini|nani|gani|lini|how much|how many|which|what|who|when)\b/.test(t);

  if (/^(habari|mambo|sasa|niaje|hujambo|hello|hi|hey|good (morning|evening|afternoon))\b/.test(t) && t.split(' ').length <= 4) return call('greeting');
  if (/^(asante|thank you|thanks|shukran)\b/.test(t)) return call('thanks');
  if (/^(help|msaada|nisaidie|unaweza kufanya nini|what can you do)/.test(t)) return call('help');

  // Questions first: they hold the same words as the commands.
  if (/(nadaiwa|ninadaiwa|tunadaiwa|\bi owe\b|do we owe|we owe)/.test(t)) return call('supplier_balance', { supplier: nameAfter(text, /(nadaiwa|daiwa) na\s+/i, vocab) ?? nameAfter(text, /\bowe\s+(?!\?)/i, vocab) ?? undefined });
  if (/(tuma|andika)\s+(kumbusho|ukumbusho)|\bremind\b|reminders?/.test(t)) return call('draft_reminders');
  if (/(hajalipa|hawajalipa|hazijalipwa|not paid|hasn'?t paid|haven'?t paid|unpaid)/.test(t) && /(oda|orders?|delivery)/.test(t)) return call('list_orders', { unpaid: true });
  if (/(nani\s+ana(ni)?dai|wanaonidai|wananidai|who owes|debtors|wanaodaiwa|madeni yangu)/.test(t)) return call('list_debtors', { min_kes: /(zaidi ya|more than|over|above|juu ya)/.test(t) && last ? last.value : 0 });
  if (/(ninunue nini|tununue nini|kununua nini|what (should|do) (i|we) buy|what to buy|buying (list|plan)|orodha ya kununua)/.test(t)) return call('buying_plan', { date: addDays(businessDay(now), dayOffset(t, now) ?? 1) });
  if (/(nini kiuzwe|kiuzwe leo|sell (today|first)|ya kuuza leo|yanaiva|zinaiva|must go today)/.test(t)) return call('get_sell_today');
  if (/(faida|margins?|profit|earns?)/.test(t)) return call('get_margins', { period: periodOf(t, 'week') });
  if (/(upotevu|(which|what|how much|gani|ngapi).*(spoil|waste|rot|oza)|spoilage|wastage)/.test(t)) return call('get_spoilage', { period: periodOf(t, 'week') });
  if (/(ripoti|\breport\b)/.test(t)) return call('get_report', { period: periodOf(t) });
  if (/(muhuri|mizani|scale|stamp|leseni|licen[cs]e|permit|kibali|cheti|certificate)/.test(t) && question) return call('compliance_status', { kind: /muhuri|mizani|scale|stamp/.test(t) ? 'scale_stamp' : /cheti|certificate/.test(t) ? 'food_certificate' : undefined });
  if (/(hesabu ya pesa|cash check|pesa iko sawa|variance)/.test(t)) return call('get_cash_check');
  if (/(tumeuza|nimeuza|mauzo|sold|sell|sales|how did (we|i) do|tumefanyaje|hesabu ya leo)/.test(t) && question) {
    const p = periodOf(t);
    return p === 'today' ? call('get_today') : call('get_summary', { period: p });
  }
  if (/(imebaki|zimebaki|yamebaki|left|remaining|in stock|stoo|stock)/.test(t) && question) return call('get_stock', { product: items()[0]?.product || undefined });
  if (/(oda|orders?)\b/.test(t) && question && !/^(andika|weka)/.test(t)) return call('list_orders', { date: addDays(businessDay(now), dayOffset(t, now) ?? 0) });

  if (/^(funga (siku|leo|hesabu))|^close (the )?(day|stall)/.test(t)) return call('start_close');
  if (/^(futa|ondoa|undo|rudisha)\b|\bundo\b|mauzo ya mwisho/.test(t)) return call('undo_last_action');

  if (/(punguza bei|mark ?down|(reduce|lower|cut) the price)/.test(t)) {
    const pr = productIn(t, vocab);
    const [a, b] = nums.length >= 2 ? [nums[nums.length - 2] as NumHit, last as NumHit] : [null, last];
    const part = /\b(nusu|half)( a)? kilo/.test(t) ? 0.5 : /\b(robo|quarter)( of)?( a)? kilo/.test(t) ? 0.25 : 1;
    return call('mark_down', { product: pr ?? '', qty: a?.value ?? part, price_kes: b?.value ?? 0, ...(/\bjana\b|yesterday/.test(t) ? { from_day: addDays(businessDay(now), -1) } : {}) });
  }
  if (/(weka|badilisha|set|change)\s+(the\s+)?(bei|price)/.test(t) && last) {
    const i = parseItems(t.slice(0, t.length).split(/\s+/).join(' '), vocab)[0];
    return call('set_price', { item: i?.product ?? '', unit: i?.unit ?? (/\b(fungu|heap)\b/.test(t) ? 'heap' : undefined), price_kes: last.value });
  }
  const code = t.match(/\btm[-\s]?(\d{3,6}[a-z]?)\b/);
  if (code) {
    const paid = /(amelipwa|amelipa|imelipwa|\bpaid\b)/.test(t);
    const status = /(imefika|imepelekwa|amepeleka|delivered)/.test(t) ? 'delivered' : /(imechukuliwa|collected|picked up)/.test(t) ? 'collected' : /(imepakiwa|packed)/.test(t) ? 'packed' : /(njiani|on the way)/.test(t) ? 'on_the_way' : /(cancel|futwa|ghairi)/.test(t) ? 'cancelled' : undefined;
    return call('update_order', { code: `TM-${code[1]!.toUpperCase()}`, status, paid: paid || undefined, method: paid ? payMethod(t) : undefined });
  }

  // Counting a crate: "kreti ina embe sabini na tano", "the crate has 75 mangoes".
  if (/\b(kreti|gunia|boksi|mkungu|crate|sack|box|bunch)\b.*\b(ina|zina|una|lina|has|had|have|holds)\b/.test(t) && last) return call('count_received', { product: productIn(t, vocab) ?? '', counted: last.value });

  if (/(oza\b|meoza|haribika|mbovu|pasuka|anguka|meliwa|rotten|rotted|spoil(ed|t)|went bad|gone bad|burst|bruised)/.test(t)) {
    const i = items()[0];
    return call('record_spoilage', { product: i?.product ?? '', qty: i?.grams ?? i?.qty ?? 1, reason: REASONS.find(([re]) => re.test(t))?.[1] ?? 'imeoza' });
  }
  if (/(tengeneza|andaa|\bmade\b|\bmake\b|prepared)/.test(t)) {
    const i = items()[0];
    if (i && ['cup', 'juice', 'platter'].includes(i.unit ?? '')) return call('make_cups', { item: i.product, count: i.qty ?? last?.value ?? 1 });
  }
  if (/(nimehesabu|tumehesabu|\bcounted\b)/.test(t)) return call('record_stock_count', { lines: items().map((i) => ({ product: i.product, counted: i.grams ?? i.qty ?? 0 })) });

  if (/(nimenunua|tumenunua|\bbought\b|\bpurchased\b)/.test(t) && items().some((i) => i.product)) {
    const parts = t.split(/,(?!\d{3})/);
    const side = (re: RegExp) => { const p = parts.find((x) => re.test(x) && !items0(x)); const n = p ? findNumbers(p) : []; return n[n.length - 1]?.value; };
    const items0 = (x: string) => parseItems(x, vocab).some((i) => i.product);
    const lines = parts.flatMap((x) => parseItems(x, vocab).filter((i) => i.product).map((i) => {
      const kwa = x.match(/\b(?:kwa|for|at)\s+(?!.*\b(?:kwa|for|at)\s)(.*)$/);
      return { product: i.product, packs: i.qty ?? 1, pack: i.pack ?? 'piece', cost_kes: kwa ? findNumbers(kwa[1] ?? '')[0]?.value : undefined, ...(i.grams ? { qty: i.grams } : {}) };
    }));
    return call('record_purchase', { supplier: nameAfter(text, /(kutoka kwa|kutoka|\bfrom)\s+/i, vocab) ?? undefined, lines, transport_kes: side(/usafiri|transport|boda|nauli/), fees_kes: side(/ushuru|fee/), method: payMethod(t) });
  }
  if (/(lipa|nimemlipa|nimelipa|\bpaid\b|\bpay\b)\s+(msambazaji|supplier)/.test(t) && last) return call('pay_supplier', { supplier: nameAfter(text, /(msambazaji|supplier)\s+/i, vocab) ?? '', amount_kes: last.value, method: payMethod(t) });

  if (/(matumizi|\bexpenses?\b|tumelipa|nimelipa|we paid|i paid)/.test(t) && last) return call('record_expense', { category: EXPENSES.find(([re]) => re.test(t))?.[1] ?? 'other', amount_kes: last.value, note: text.replace(/^(matumizi|expenses?)\s*:?\s*/i, '') });
  if (/(amelipa|ameleta pesa|\bpaid\b|payment from)/.test(t) && last) return call('record_payment', { customer: nameBefore(text, /\s(amelipa|ameleta|paid)\b/i) ?? nameAfter(text, /payment from\s+/i, vocab) ?? '', amount_kes: last.value, method: payMethod(t) === 'mpesa' ? 'mpesa' : 'cash' });

  if (/(\boda\b|\border\b)/.test(t)) {
    const when = t.match(/\bsaa\b.*$/)?.[0] ?? t.match(/\b\d{1,2}\s?(am|pm)\b/)?.[0] ?? '';
    const tod = when ? parseTimeOfDay(when, opts.hours) : null;
    const its = parseItems(t.replace(/\bsaa\b.*$/, '').replace(/^.*?\b(oda|order)\b\s*(ya|of|for)?/, ''), vocab);
    return call('create_order', {
      customer: nameAfter(text, /\s(kwa|for)\s+(?=\D)/i, vocab) ?? '', items: its.map(({ product, unit, qty, grams }) => ({ product, unit, qty: qty ?? 1, ...(grams ? { grams } : {}) })),
      date: addDays(businessDay(now), dayOffset(t, now) ?? 0), time: tod ? `${String(tod.hour).padStart(2, '0')}:${String(tod.minute).padStart(2, '0')}` : undefined, delivery: /(peleka|deliver)/.test(t),
    });
  }
  if (/\b(deni|credit|mkopo|kopesha)\b/.test(t)) {
    const its = items().filter((i) => i.product);
    return call('add_debt', { customer: nameAfter(text, /(deni\s+(ya|la|kwa)|credit\s+(for|to)|mkopo\s+(wa|kwa)|kopesha)\s+/i, vocab) ?? '', ...(its.length ? { items: its } : { amount_kes: last?.value }) });
  }
  const its = items().filter((i) => i.product);
  if (its.length && (nums.length || its.some((i) => i.grams) || /(nimeuza|tumeuza|\bsold\b|\buza\b|\bsell\b)/.test(t))) return call('record_sale', { items: its, method: payMethod(t) });
  return call('unknown', { text });
}
function productIn(t: string, vocab: Vocab[]): string | null {
  const toks = tokenize(t);
  for (let i = 0; i < toks.length; i++) { const p = productAt(toks, i, vocab); if (p) return p.name; }
  return null;
}
