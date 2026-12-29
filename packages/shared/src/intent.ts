// The offline assistant's parser (sections 7.13, 9.4 and 9.7): English, Kiswahili or Sheng → the same tool call the live
// assistant makes. It only reads words; tools.ts finds the fruit, the customer and the price in the book.
import { parseBooking } from './calendar';
import { CATALOGUE } from './catalogue';
import { addDays, businessDay } from './money';
import { findNumbers, isNumWord, tokenize, type NumHit } from './swnum';
import { dayOffset, parseTimeOfDay } from './swtime';
import { readMore } from './intent-more';
import type { Focus } from './proactive';
import type { ExpenseCategory, ItemKind, Lang, Pack, PayMethod } from './types';

export interface ToolCall { tool: string; args: Record<string, unknown> }
/** A call that waits for an amount. `near`: what the amount should be close to (kilos, or pieces), when the book has a guess. */
export interface Waiting extends ToolCall { near?: number; /** The answer is one number, and this is where it goes: the cash in the box, what a crate cost. */ field?: string }
export interface Parsed { call: ToolCall; lang: Lang }
export interface SpokenItem { product: string; unit?: ItemKind; pack?: Pack; qty?: number; grams?: number; money?: number; each_kes?: number }
export interface Vocab { name: string; words: string[] }
export const BASE_VOCAB: Vocab[] = CATALOGUE.map((c) => ({ name: c.name_en, words: c.words }));

const SW_HINT = /\b(kumbuka|kwamba|nikumbushe|nifanye|nionyeshe|niambie|mwambie|waambie|tunafungua|tunafunga|fungua|kengele|kalenda|wateja|zawadi|unajua|kuhusu|anaweza|hawezi|ukurasa|jumatatu|jumanne|jumatano|alhamisi|ijumaa|jumamosi|jumapili|asi[a-z]{2,}|mkumbushe|wakumbushe|kumbusha|amekopa|anakopa|alikopa|wamekopa|atalipa|ya|za|la|wa|na|kwa|vya|leo|jana|kesho|deni|bei|nani|nini|weka|andika|tumeuza|nimeuza|nimenunua|tumenunua|fungu|kreti|nusu|robo|embe|ndizi|parachichi|machungwa|zabibu|imeoza|zimeoza|amelipa|ripoti|habari|funga|siku|matumizi|upotevu|uza|punguza|ngapi|lini|mwezi|wiki|wote|soko|asante|mambo|niaje|sasa|futa|rudisha|ondoa|shusha|oda|msaada|nisaidie|amechukua|anachukua|ndiyo|hapana|pesa|gani|tatizo|shida|mteja|ongeza|stoo|usafiri|ushuru|kodi|mauzo|faida|iko|kuna|hakuna|zangu|mia|elfu|mbili|tatu|nne|tano|sita|saba|nane|tisa|kumi|imepakiwa|imefika|ananidai|anadaiwa|anataka|alileta|(?:nime|tume|ame|wame|zime|yame|sija|hatuja|haja|nita|tuta)[a-z]{2,})\b/gi;
const EN_HINT = /\b(sold|bought|paid|got|received|took|gave|give|made|make|threw|spoiled|ate|remind|mark|put|add|show|cancel|deliver(?:ed)?|the|of|for|from|to|on|and|at|with|my|we|i|he|she|they|is|are|was|did|do|does|has|have|how|what|who|which|when|today|tomorrow|yesterday|debt|credit|order)\b/gi;
const count = (t: string, re: RegExp) => t.match(re)?.length ?? 0;
/** People mix the two, and a market keeps its Kiswahili name in an English sentence: the language with more words wins. */
export const detectLang = (s: string): Lang => { const t = s.replace(/\bm-?\s?pesa\b/gi, ''); const sw = count(t, SW_HINT); return sw > 0 && sw >= count(t, EN_HINT) ? 'sw' : 'en'; };

export const UNIT: Array<[RegExp, ItemKind]> = [
  [/^(fungu|mafungu|heaps?|piles?)$/, 'heap'], [/^(kilos?|kgs?|kilograms?|gramu|grams?|gms?|g)$/, 'weight'], [/^(kikombe|vikombe|cups?|salads?|saladi)$/, 'cup'],
  [/^(jagi|majagi|jugs?|glasi|glass|glasses|juisi|juice|juices)$/, 'juice'], [/^(sahani|platters?|plates?)$/, 'platter'], [/^(kipande|vipande|pieces?|pcs)$/, 'piece'],
];
const PACK: Array<[RegExp, Pack]> = [[/^(kreti|makreti|crates?)$/, 'crate'], [/^(gunia|magunia|sacks?|bags?)$/, 'sack'], [/^(boksi|maboksi|box|boxes|cartons?|katoni)$/, 'box'], [/^(mkungu|mikungu|bunch|bunches)$/, 'bunch']];
export const pick = <T>(table: Array<[RegExp, T]>, w: string): T | undefined => table.find(([re]) => re.test(w))?.[1];
const GRAMS = /^(gramu|grams?|gms?|g)$/;
const HALF = /^(nusu|unusu|half)$/;
const PART = /^(nusu|unusu|half|robo|quarter)$/;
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

/** The number that belongs to the word at `at`: "10 kilos", "kilo kumi", "two and a half kilos". */
const beside = (toks: string[], nums: NumHit[], at: number): NumHit | undefined =>
  nums.find((n) => n.end === at || n.start === at + 1 || (n.end < at && toks.slice(n.end, at).every((w) => PART.test(w) || w === 'a' || w === 'and' || w === 'na')));
/** The weight said in these words: "nusu kilo", "kilo moja na nusu", "10 kg", "500 g". */
function gramsOf(toks: string[], nums: NumHit[], at: number): number | undefined {
  const n = at >= 0 ? beside(toks, nums, at) : undefined;
  if (at >= 0 && GRAMS.test(toks[at] as string)) return n && Math.round(n.value);
  const part = toks.some((w) => HALF.test(w)) ? 0.5 : toks.some((w) => PART.test(w)) ? 0.25 : 0;
  return at < 0 && !part ? undefined : Math.round(((n?.value ?? (part ? 0 : 1)) + part) * 1000);
}
/** The weight in a whole sentence, whatever it is of. */
function weightIn(t: string): number | undefined {
  const toks = tokenize(t);
  const at = toks.findIndex((w) => pick(UNIT, w) === 'weight');
  return at < 0 ? undefined : gramsOf(toks, findNumbers(toks.join(' ')), at);
}
const FILLER = /^(ya|za|la|wa|na|of|a|the|it|they|there|i|we|is|are|was|were|ni|ina|zina|una|yana|kuna|ilikuwa|zilikuwa|yalikuwa|kama|karibu|about|counted|weighed|weighs?|had|has|have|nimehesabu|tumehesabu|nimepima|tumepima|zote|in|all|only|tu)$/;
/** An amount and nothing else, the answer to "how many?": "150", "kilo kumi", "2 crates", "it weighed 10 kilos". A fruit may be named. */
export function parseAmount(text: string, vocab: Vocab[] = BASE_VOCAB): { qty?: number; grams?: number; pack?: Pack; product?: string } | null {
  const toks = tokenize(text);
  const nums = findNumbers(toks.join(' '));
  const named = toks.map((_, i) => productAt(toks, i, vocab)).find((x) => x);
  const start = named ? toks.findIndex((_, i) => productAt(toks, i, vocab)) : -1;
  if (!toks.every((w, i) => FILLER.test(w) || PART.test(w) || pick(UNIT, w) === 'weight' || pick(UNIT, w) === 'piece' || pick(PACK, w) || nums.some((n) => i >= n.start && i < n.end) || (named && i >= start && i < named.end))) return null;
  const pack = toks.map((w) => pick(PACK, w)).find((x) => x);
  const grams = weightIn(text);
  const n = nums.find((x) => !(grams && x === beside(toks, nums, toks.findIndex((w) => pick(UNIT, w) === 'weight'))));
  if (grams === undefined && !n && !pack) return null;
  return { ...(pack || (n && grams === undefined) ? { qty: n?.value ?? 1 } : {}), ...(grams === undefined ? {} : { grams }), ...(pack ? { pack } : {}), ...(named ? { product: named.name } : {}) };
}

/** The waiting call with the amount in it, when `text` is an answer to its "how many?"; null when it is something new. */
const AROUND = /^(there|is|are|it|was|were|they|cost|costs|i|we|have|has|had|counted|paid|only|just|about|kes|ksh|bob|shillings?|shilingi|sh|in|the|box|cash|taslimu|a|of|for|all|zote|ni|kuna|nina|tuna|zilikuwa|ilikuwa|kama|kwa|kwenye|kasha|pesa|tu|karibu|nimehesabu|nililipa|tulilipa|exactly|ok|okay|and|na)$/;
const DIGITS = [['zero', 'oh', 'sifuri'], ['one', 'moja'], ['two', 'mbili'], ['three', 'tatu'], ['four', 'nne'], ['five', 'tano'], ['six', 'sita'], ['seven', 'saba'], ['eight', 'nane'], ['nine', 'tisa']];
/** Four digits typed or said one by one: "1234", "one two three four". */
export function pinIn(text: string): string | null {
  const typed = text.match(/\b\d{4}\b/)?.[0];
  if (typed) return typed;
  const said = tokenize(text).map((w) => (/^\d$/.test(w) ? w : String(DIGITS.findIndex((x) => x.includes(w))))).filter((x) => x !== '-1');
  return said.length === 4 ? said.join('') : null;
}
export function answerTo(next: Waiting, text: string, vocab: Vocab[] = BASE_VOCAB, now = new Date()): ToolCall | null {
  if (next.field === 'when') { const b = parseBooking(`x ${text}`, now); return b && !b.vague && b.title === 'X' ? { tool: next.tool, args: { ...next.args, date: b.starts_on, ...(b.start_time ? { time: b.start_time } : {}), ...(b.repeat === 'none' ? {} : { repeat: b.repeat, repeat_every: b.repeat_every }) } } : null; }
  if (next.field === 'pin') { const pin = pinIn(text); return pin ? { tool: next.tool, args: { ...next.args, pin } } : null; }
  if (next.field) {
    const toks = tokenize(text);
    const nums = findNumbers(toks.join(' '));
    if (/^(nothing|none|zero|empty|hakuna( kitu)?|sifuri)$/i.test(text.trim().replace(/[.!]$/, ''))) return { tool: next.tool, args: { ...next.args, [next.field]: 0 } };
    return nums.length === 1 && toks.every((w, i) => AROUND.test(w) || nums.some((n) => i >= n.start && i < n.end)) ? { tool: next.tool, args: { ...next.args, [next.field]: Math.round(nums[0]!.value) } } : null;
  }
  const a = parseAmount(text, vocab);
  if (!a) return null;
  const buying = next.tool === 'record_purchase';
  const line = (next.args.lines as Array<Record<string, unknown>> | undefined)?.[0];
  if (a.pack && !buying) return null;
  if (a.product && a.product !== (line ?? next.args).product) return null;
  // "Five mangoes" after a guess of 160 is a sale, not the count of the crates.
  const n = a.grams === undefined ? a.qty ?? 0 : a.grams / 1000;
  if (a.product && next.near && (n < next.near / 3 || n > next.near * 3)) return null;
  const said = (key: string) => (a.grams === undefined ? { [key]: a.qty } : { grams: a.grams });
  if (buying) return { tool: next.tool, args: { ...next.args, lines: [{ ...line, packs: a.qty, pack: a.pack ?? 'piece', ...(a.grams === undefined ? {} : { grams: a.grams }) }] } };
  if (line) return { tool: next.tool, args: { ...next.args, lines: [{ ...line, ...said('counted') }] } };
  return { tool: next.tool, args: { ...next.args, ...said(next.tool === 'count_received' ? 'counted' : 'qty') } };
}

/** "fungu tatu za embe" → 3 heaps of mango; "nusu kilo ya zabibu" → 500 g; "zabibu ya mia moja" → KSh 100 of grapes. */
export function parseItems(text: string, vocab: Vocab[] = BASE_VOCAB): SpokenItem[] {
  const out: SpokenItem[] = [];
  const marked = text.replace(/,(?!\d{3})/g, ' | ');
  const all = tokenize(marked);
  const spans = findNumbers(marked);
  const inNumber = (i: number) => spans.some((n) => i > n.start && i < n.end);
  // Cut at commas and at every "na / and" that is not inside a number, nor in "kilo mbili na nusu" and "two and a half kilos".
  const cuts = [-1];
  all.forEach((w, i) => {
    if (w !== '|' && !['na', 'and', 'plus'].includes(w)) return;
    const from = all.slice((cuts[cuts.length - 1] as number) + 1, i);
    const part = PART.test(all[i + 1] ?? '') || (all[i + 1] === 'a' && PART.test(all[i + 2] ?? ''));
    const whole = part && isNumWord(from[from.length - 1] ?? '') && (from.some((x) => pick(UNIT, x) === 'weight') || !from.some((_, k) => productAt(from, k, vocab)));
    if (w === '|' || (!inNumber(i) && !whole)) cuts.push(i);
  });
  cuts.push(all.length);
  for (let c = 0; c < cuts.length - 1; c++) {
    const toks = all.slice((cuts[c] as number) + 1, cuts[c + 1]);
    const nums = findNumbers(toks.join(' '));
    let prod: { name: string; start: number; end: number } | null = null;
    let unit: ItemKind | undefined;
    let pack: Pack | undefined;
    let unitAt = -1;
    let packAt = -1;
    toks.forEach((w, i) => {
      if (!prod) { const p = productAt(toks, i, vocab); if (p) prod = { name: p.name, start: i, end: p.end }; }
      const u = pick(UNIT, w);
      // "Passion juice cup" and "vikombe vya juisi": the first unit word is the one that is counted.
      if (u && !unit) { unit = u; unitAt = i; }
      const k = pick(PACK, w);
      if (k && !pack) { pack = k; packAt = i; }
    });
    const p = prod as { name: string; start: number; end: number } | null;
    const made = unit === 'cup' || unit === 'juice' || unit === 'platter';
    if (!p && !made) continue;
    const used = new Set<NumHit>();
    const kwa = toks.findIndex((w) => w === 'kwa' || w === 'for' || w === '@');
    // "2 crates of grapes, 10 kilos": the number at the crate counts crates, the one at the kilo is the weight.
    const at = pack && unit === 'weight' ? packAt : Math.max(unitAt, packAt);
    const count = nums.find((n) => (kwa < 0 || n.start < kwa || (p && n.end === p.start)) && (at >= 0 ? n.start === at + 1 || n.end === at || (made && n.end <= at) || (n.end < at && toks.slice(n.end, at).every((w) => /^(and|a|na|half|quarter|nusu|robo)$/.test(w))) : p && (n.start === p.end || n.end === p.start || (n.end === p.start - 1 && OF.has(toks[p.start - 1] ?? '')))));
    if (count) used.add(count);
    const item: SpokenItem = { product: p?.name ?? '' };
    if (made && !p) item.product = nameOfMade(toks, unitAt);
    if (unit) item.unit = unit;
    if (pack) item.pack = pack;
    const grams = unit === 'weight' || !pack ? gramsOf(toks, nums, unit === 'weight' ? unitAt : -1) : undefined;
    if (grams !== undefined) {
      item.unit = 'weight';
      item.grams = grams;
      if (pack) item.qty = count?.value ?? 1;
    } else {
      const one = p && !count && !unit && !pack && /^(a|an)$/.test(toks[p.start - 1] ?? '');
      const money = p && !one && nums.find((n) => !used.has(n) && n.start === p.end + 1 && ['ya', 'za', 'la', 'worth', 'for'].includes(toks[p.end] ?? ''));
      if (money && !count && !unit && !pack) item.money = money.value;
      else {
        // "fungu mbili za hamsini za embe": the heaps that cost 50.
        const each = unit === 'heap' && nums.find((n) => !used.has(n) && OF.has(toks[n.start - 1] ?? '') && n.value >= 10);
        if (each) item.each_kes = each.value;
        // No number and nothing to count by: "mangoes" alone does not say how many.
        const qty = count?.value ?? (unit || pack || one ? 1 : undefined);
        if (qty !== undefined) item.qty = pack && toks.some((w) => PART.test(w)) ? (count ? qty : 0) + (toks.some((w) => HALF.test(w)) ? 0.5 : 0.25) : qty;
      }
    }
    out.push(item);
  }
  return out;
}
const nameOfMade = (toks: string[], unitAt: number): string => {
  const rest = toks.slice(unitAt).join(' ');
  if (/saladi|salad|mchanganyiko|mix/.test(toks.join(' '))) return 'salad';
  if (/juisi|juice/.test(rest)) return 'juice';
  return /sahani|platter|plate/.test(rest) ? 'platter' : 'cup';
};

const STOP = /^(by|via|with|kesho|leo|jana|saa|asubuhi|mchana|jioni|usiku|cash|m-?pesa|mpesa|tomorrow|today|yesterday|at|on|kwa|for|amelipa|paid|fungu|mafungu|kilo|nusu|robo|kreti|kikombe|vikombe|sahani|heaps?|kg|half|pesa|ngapi|how|much|,)$/i;
export const title = (s: string) => s.split(/\s+/).filter(Boolean).map((w, i) => (i > 0 && /^(ya|wa|la|of|na)$/i.test(w) ? w.toLowerCase() : (w[0] ?? '').toUpperCase() + w.slice(1).toLowerCase())).join(' ');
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
  const words = text.slice(0, m.index).replace(/^(andika|record|weka)\s+/i, '').replace(/\s+(has|have|had|just|already|today|leo|jana|yesterday|tayari)$/i, '').trim();
  return words ? title(words) : null;
}
function periodOf(t: string, other: 'today' | 'week' = 'today'): string {
  if (/\b(mwezi|month)\b/.test(t)) return 'month';
  if (/\b(wiki|week)\b/.test(t)) return 'week';
  if (/\b(jana|yesterday)\b/.test(t)) return 'yesterday';
  return /\b(leo|today)\b/.test(t) ? 'today' : other;
}
export const EXPENSES: Array<[RegExp, ExpenseCategory]> = [
  [/ushuru|market fee|council|kanjo/, 'market_fee'], [/usafiri|transport|fare|nauli|boda/, 'transport'], [/kodi|rent/, 'stall_rent'], [/mifuko|vikombe|bags?|cups?/, 'bags_cups'],
  [/barafu|\bice\b/, 'ice'], [/kisu|visu|knife|knives|mbao za|board/, 'knives_boards'], [/mshahara|mishahara|wages|salary|malipo ya/, 'wages'], [/leseni|licen[cs]e|permit|kibali/, 'licence'],
  [/mizani|scale/, 'scale'], [/simu|airtime|data|bundles|phone/, 'phone'], [/\bmaji\b|\bwater\b/, 'water'],
];
const REASONS: Array<[RegExp, string]> = [[/pasuka|burst|cracked|split/, 'imepasuka'], [/liwa|wadudu|insects?|eaten|pests?/, 'imeliwa'], [/anguka|fell|dropped|bruised/, 'imeanguka']];

export interface Known { /** Names in the book, so a sentence about them is understood. */ staff?: string[]; customers?: string[]; events?: string[]; focus?: Focus; now?: Date; vocab?: Vocab[]; hours?: { open: string; close: string }; /** Whom the owner buys from: "nimelipa Wakulima 2000" is a payment to them. */ suppliers?: string[] }
/** The tools that write something from a plain statement. A question, a "not" and a "will" never write. */
const WRITES = new Set(['record_sale', 'record_purchase', 'record_spoilage', 'make_cups', 'count_received', 'record_stock_count', 'add_debt', 'record_payment', 'record_expense', 'pay_supplier', 'create_order', 'add_customer', 'mark_down', 'set_price']);
const ASKS = /\b(ngapi|nini|nani|gani|lini|how much|how many|which|what|who|when|did (we|i|he|she|they)|do (we|i|you)|have (we|i)|is there|are there)\b/;
const NOT_DONE = /\b(not|did ?n'?t|do ?n'?t|have ?n'?t|has ?n'?t|was ?n'?t|never|will|going to)\b|\b(sija|hatuja|haja|hawaja|siku(?=uz|nunu|lip|tup)|hatuku|haku(?=uz|nunu|lip)|hawaku|usi|msi|nita|tuta|ata(?=nunua|lipa|uza))[a-z]+/;
/** "...and will pay tomorrow": credit, not something that has not happened. */
const LATER = /\b(will pay|to pay|paying|atalipa|watalipa|alipe)\s+(later|tomorrow|soon|next \w+|on \w+day|baadaye|kesho|wiki ijayo|mwisho wa mwezi)\b/;
export function parseIntent(input: string, opts: Known = {}): Parsed {
  const more = readMore(input, opts);
  if (more) return { call: more, lang: detectLang(input.toLowerCase()) };
  const p = read(input, opts);
  const t = input.toLowerCase().replace(LATER, '');
  return WRITES.has(p.call.tool) && (ASKS.test(t) || NOT_DONE.test(t)) ? { ...p, call: { tool: 'unknown', args: { text: input.trim() } } } : p;
}
function read(input: string, opts: Known): Parsed {
  const text = input.trim();
  const t = text.toLowerCase().replace(/\s+/g, ' ');
  const vocab = opts.vocab ?? BASE_VOCAB;
  const lang = detectLang(t);
  const now = opts.now ?? new Date();
  const nums = findNumbers(t);
  const last = nums[nums.length - 1];
  const call = (tool: string, args: Record<string, unknown> = {}): Parsed => ({ call: { tool, args }, lang });
  const items = () => parseItems(t, vocab);
  const said = (grams: number | undefined, n: number | undefined) => (grams !== undefined ? { grams } : { counted: n });
  const question = t.includes('?') || ASKS.test(t);

  if (/^(habari|mambo|sasa|niaje|hujambo|hello|hi|hey|good (morning|evening|afternoon))\b/.test(t) && t.split(' ').length <= 4) return call('greeting');
  if (/^(asante|thank you|thanks|shukran)\b/.test(t)) return call('thanks');
  if (/^(help|msaada|nisaidie|unaweza kufanya nini|what can you do)/.test(t)) return call('help');

  const fruit = () => items()[0]?.product || productIn(t, vocab) || undefined;

  // Questions first: they hold the same words as the commands.
  const debtor = nameBefore(text, /\s(anadaiwa|ana deni|anadai)\b/i) ?? (question ? nameAfter(text, /(deni la|does|has|do)\s+/i, vocab) : null);
  if (debtor && /(anadaiwa|\bdeni\b|\bowes?\b|\bdebt\b)/.test(t) && !/^(i|we|you)$/i.test(debtor) && !/\b(i|we) owe\b/.test(t)) return call('find_customer', { query: debtor.replace(/\s+(ni|owes?|now|sasa)( .*)?$/i, '') });
  if (/\b(nadaiwa|ninadaiwa|tunadaiwa|i owe|do we owe|we owe)\b/.test(t)) return call('supplier_balance', { supplier: nameAfter(text, /(nadaiwa|daiwa)( ngapi)? na\s+(?!wasambazaji|msambazaji)/i, vocab) ?? nameAfter(text, /\bowe\s+(?!\?|(?:the |my |our |all )*(?:suppliers?|people|anyone|everyone)\b)/i, vocab) ?? undefined });
  if (/\b(kumbusho|ukumbusho|vikumbusho|(m|wa)?kumbush[ae]|remind|reminders?)\b/.test(t)) {
    const who = nameAfter(text, /\b(reminders?\s+(?:to|for)|(?:u|vi)?kumbusho\s+(?:kwa|wa)|remind|(?:m|wa)?kumbush[ae])\s+/i, vocab)?.replace(/\s+(to|about|that|alipe|walipe|kulipa|kuhusu|deni)\b.*$/i, '') ?? '';
    if (/^(me|us)\b/i.test(who)) return call('unknown', { text });
    return call('draft_reminders', who && !/^(all|every(one|body)|them|those|the|my|our|people|customers?|debtors?|whoever|wote|wateja|wadeni|wanaodaiwa|watu|reminders?)\b/i.test(who) ? { customers: [who] } : {});
  }
  const code = t.match(/\btm[-\s]?(\d{3,6}[a-z]?)\b/);
  if (code && question) return call('list_orders', { code: `TM-${code[1]!.toUpperCase()}` });
  if (/(hajalipa|hawajalipa|hazijalipwa|not paid|hasn'?t paid|haven'?t paid|unpaid)/.test(t) && /(oda|orders?|delivery)/.test(t)) return call('list_orders', { unpaid: true });
  if (/(nani\s+(hajalipa|hawajalipa)|who (has|have) ?n[o']?t( yet)? paid|nani\s+ana(ni)?dai|wanaonidai|wananidai|who owes|debtors|wanaodaiwa|madeni yangu)/.test(t)) return call('list_debtors', { min_kes: /(zaidi ya|more than|over|above|juu ya)/.test(t) && last ? last.value : 0 });
  if (/(ninunue nini|tununue nini|kununua nini|what (should|do) (i|we) buy|what to buy|buying (list|plan)|orodha ya kununua)/.test(t)) return call('buying_plan', { date: addDays(businessDay(now), dayOffset(t, now) ?? 1) });
  if (/(nini kiuzwe|kiuzwe leo|sell (today|first)|ya kuuza leo|yanaiva|zinaiva|must go today)/.test(t) && !/\b(how much|how many|did|ngapi)\b/.test(t)) return call('get_sell_today');
  if (/(faida|profit)/.test(t) && !/(gani|zaidi|which|most|best|fruit|tunda|margin)/.test(t)) return call('get_report', { period: periodOf(t) });
  if (/(faida|margins?|profit|earns?)/.test(t)) return call('get_margins', { period: periodOf(t, 'week') });
  if (/(upotevu|(which|what|how much|how many|gani|ngapi|nini).*(spoil|waste|rot|oza)|spoilage|wastage)/.test(t)) return call('get_spoilage', { period: periodOf(t, 'week') });
  if (/(ripoti|\breport\b)/.test(t)) return call('get_report', { period: periodOf(t) });
  if (/(muhuri|mizani|scale|stamp|leseni|licen[cs]e|permit|kibali|cheti|certificate)/.test(t) && question) return call('compliance_status', { kind: /muhuri|mizani|scale|stamp/.test(t) ? 'scale_stamp' : /cheti|certificate/.test(t) ? 'food_certificate' : /soko|market/.test(t) ? 'market_licence' : /licen[cs]es\b/.test(t) ? undefined : 'business_permit' });
  if (/(hesabu ya pesa|cash check|pesa iko sawa|variance|cash (is )?(right|correct|short)|cash should|kasha(ni)? .*ngapi)/.test(t)) return call('get_cash_check');
  if (/\b(alerts?|attention|tatizo|matatizo|shida|arifa)\b/.test(t)) return call('get_alerts');
  if (/\b(prices?|cost|bei|how much (is|are|for))\b/.test(t) && question && fruit() && !/(meuza|sold|sell|bought|nunu)/.test(t)) return call('get_price', { product: fruit() });
  if ((/(meuza|mauzo|\bsold\b|\bsell\b|how did (we|i) do|tumefanyaje|hesabu ya leo|(money|cash) .*(make|made|get|got|take|took)|mepata .*pesa|mepata ngapi)/.test(t) && question) || /^(total |all |our )*sales\b|^mauzo (ya|yote|wiki|mwezi|leo|jana)/.test(t)) {
    const p = periodOf(t);
    const of = fruit();
    return p === 'today' ? call('get_today', of ? { product: of } : {}) : call('get_summary', { period: p, ...(of ? { product: of } : {}) });
  }
  if (((/(imebaki|zimebaki|yamebaki|\bleft\b|remaining|in stock|\bstoo\b|\bstock\b|\bdo (we|i) (still )?have\b|\b(tuna|nina|kuna|una)\b)/.test(t) && question) || /^(the |my |our )*(stock|stoo|stoki)$/.test(t.replace(/[?.!]/g, '')))) return call('get_stock', { product: fruit() });
  if (/\b(oda|orders?)\b/.test(t) && !/^(andika|weka|write|new)\b/.test(t) && !items().some((i) => i.product) && (question || /\borders\b/.test(t) || /\b(my|zangu|today'?s|za leo|za kesho|all|zote|show|list|nionyeshe)\b/.test(t))) return call('list_orders', { date: addDays(businessDay(now), dayOffset(t, now) ?? 0) });

  if (/^(tu)?funga? (siku|leo|hesabu|duka)|^tufunge\b|^(let'?s |let us |please )?close( up)?( (the|our|my) (day|stall|shop)| now)?$|^close (the )?(day|stall)/.test(t.replace(/[.!]$/, ''))) return call('start_close');
  // "Futa oda TM-1041" cancels that order, "rudisha bei ya kawaida" is about a price: neither takes back the last thing done.
  if (/\bundo\b|^(cancel|delete|remove|take back) (that|it|the last)\b/.test(t) || (/^(futa|ondoa|rudisha)\b/.test(t) && !code && !/\bbei\b/.test(t) && !items().some((i) => i.product))) return call('undo_last_action', /\b(sale|mauzo)\b/.test(t) ? { what: 'sale' } : {});

  if (/(punguza bei|mark ?down|(reduce|lower|cut) the price)/.test(t)) {
    // "The watermelon cups" are the cups, not the watermelons.
    const cup = items().find((i) => i.unit === 'cup' || i.unit === 'juice');
    const pr = cup ? (cup.product === cup.unit ? cup.product : `${cup.product} ${cup.unit}`) : productIn(t, vocab);
    const [a, b] = nums.length >= 2 ? [nums[nums.length - 2] as NumHit, last as NumHit] : [null, last];
    const grams = weightIn(t.replace(/(half |quarter |quarter of |nusu |robo )?\b(?:a|per|each|every|kwa|kila) (?:kilo|kg)\b/, (_, part?: string) => `${part ?? '1 '}kilo`));
    return call('mark_down', { product: pr ?? '', ...(grams ? { grams } : { qty: a?.value ?? 1 }), price_kes: b?.value ?? 0, ...(/\bjana\b|yesterday/.test(t) ? { from_day: addDays(businessDay(now), -1) } : {}) });
  }
  if (/(weka|badilisha|set|change)\s+(the\s+)?(bei|price)/.test(t) && last) {
    const i = parseItems(t.slice(0, t.length).split(/\s+/).join(' '), vocab)[0];
    return call('set_price', { item: i?.product ?? '', unit: i?.unit ?? (/\b(fungu|heap)\b/.test(t) ? 'heap' : undefined), price_kes: last.value });
  }
  if (code) {
    const paid = /(amelipwa|amelipa|imelipwa|\bpaid\b)/.test(t);
    const status = /(imefika|imepelekwa|amepeleka|delivered)/.test(t) ? 'delivered' : /(imechukuliwa|collected|picked up)/.test(t) ? 'collected' : /(imepakiwa|packed)/.test(t) ? 'packed' : /(njiani|on the way)/.test(t) ? 'on_the_way' : /(cancel|futwa|futa\b|ghairi)/.test(t) ? 'cancelled' : undefined;
    return call('update_order', { code: `TM-${code[1]!.toUpperCase()}`, status, paid: paid || undefined, method: paid ? payMethod(t) : undefined });
  }

  const add = text.match(/^(?:add|ongeza|andika|sajili|new)\s+(?:a\s+)?(?:new\s+)?(?:customer|mteja)(?:\s+mpya)?\s*:?\s+([^\d+,]+?)[\s,]*(\+?\d[\d\s-]{7,})?$/i);
  if (add) return call('add_customer', { name: title(add[1] as string), ...(add[2] ? { phone: add[2].trim() } : {}) });

  // Counting a crate: "kreti ina embe sabini na tano", "the crate has 75 mangoes".
  if (/\b(kreti|gunia|boksi|mkungu|crate|sack|box|bunch)\b.*\b(ina|zina|una|lina|has|had|have|holds)\b|\b(ina|zina|yana)\s+(kilo|gramu)\b/.test(t) && last) return call('count_received', { product: productIn(t, vocab) ?? '', ...said(weightIn(t), last.value) });
  if (/(\bweigh(ed|s)?\b|nimepima|tumepima)/.test(t) && !/(\bsold\b|meuza)/.test(t) && weightIn(t)) return call('count_received', { product: productIn(t, vocab) ?? '', grams: weightIn(t) });

  const gone = /\b(gave|given|give) (away|out|for free|free)|\bfor free\b|\bbure\b|(nime|tume|ame|wame)gawa/.test(t) ? 'give' : /\b(we|i) (ate|eat)\b|\b(ate|eaten)\b|own use|(nime|tume|ame|wame|me)kula\b/.test(t) && !/wadudu|insects?|pests?|\brats?\b|panya/.test(t) ? 'own_use' : null;
  if (gone) {
    const i = items()[0];
    return call('record_spoilage', { product: i?.product ?? '', ...(i?.grams ? { grams: i.grams } : i?.qty !== undefined ? { qty: i.qty } : {}), kind: gone });
  }
  if (/(oza\b|meoza|\b(threw|thrown|throw|throwing)\b.*\b(away|out)\b|(nime|tume|ame|wame|zime)tupw?a\b|\beaten\b|haribika|mbovu|pasuka|anguka|meliwa|rotten|rotted|spoil(ed|t)|went bad|gone bad|burst|bruised)/.test(t)) {
    const i = items()[0];
    return call('record_spoilage', { product: i?.product ?? '', ...(i?.grams ? { grams: i.grams } : i?.qty !== undefined ? { qty: i.qty } : {}), reason: REASONS.find(([re]) => re.test(t))?.[1] ?? 'imeoza' });
  }
  if (/(tengeneza|andaa|\bmade\b|\bmake\b|prepared)/.test(t)) {
    const i = items()[0];
    if (i && ['cup', 'juice', 'platter'].includes(i.unit ?? '')) return call('make_cups', { item: i.product, count: i.qty ?? last?.value ?? 1 });
  }
  if (/(nimehesabu|tumehesabu|\bcounted\b)/.test(t)) return call('record_stock_count', { lines: items().map((i) => ({ product: i.product, ...said(i.grams, i.qty) })) });

  if (/(nimenunua|tumenunua|\bbought\b)/.test(t) && !productIn(t, vocab) && last) { const c = EXPENSES.find(([re]) => re.test(t))?.[1]; if (c) return call('record_expense', { category: c, amount_kes: last.value, note: text }); }
  // "Mama Achieng bought 3 mangoes" is a sale to her; "I bought 3 crates" and "Asha bought 2 crates" are purchases.
  const before = t.match(/^(.+?)\s(?:bought|purchased|amenunua)\b/)?.[1] ?? '';
  const buyer = before && !/\b(i|we|today|yesterday|morning|just|then)\b/.test(before) && !items().some((i) => i.pack) ? title(before) : null;
  if (!buyer && (/(nimenunua|tumenunua|\bbought\b|\bpurchased\b)/.test(t) || (/(\b(got|received)\b|(nime|tume)(pokea|pata)\b)/.test(t) && items().some((i) => i.pack))) && items().some((i) => i.product)) {
    // Each fruit with its own price: cut at commas, before the transport, and at the "and" that starts the next crate.
    const parts = t.replace(/(?<=\b(?:for|kwa|at)\s[^,]{1,60})\s(?:and|plus|na)\s+(?!(?:a |an )?(?:half|quarter|nusu|robo)\b)(?=(?:[\w.]+\s+)?(?:crates?|sacks?|box(?:es)?|bunch(?:es)?|pieces?|kilos?|kgs?|kreti|makreti|gunia|magunia|boksi|maboksi|mkungu|mikungu|kilo|vipande)\b)/g, ' , ').split(/,(?!\d{3})|\b(?:and|plus|with|na|pamoja na)\s+(?=(?:the\s+)?(?:\d+\s+(?:for|kwa|ya)\s+)?(?:transport|boda|fare|usafiri|nauli|ushuru|market fee|fees?)\b)/);
    const side = (re: RegExp) => { const p = parts.find((x) => re.test(x) && !items0(x)); const n = p ? findNumbers(p) : []; return n[n.length - 1]?.value; };
    const items0 = (x: string) => parseItems(x, vocab).some((i) => i.product);
    // One price for two fruits does not say what each cost.
    const lines = parts.flatMap((x) => parseItems(x, vocab).filter((i) => i.product).map((i, _, all) => {
      const kwa = x.match(/\b(?:kwa|for|at)\s+(?!.*\b(?:kwa|for|at)\s)(.*)$/);
      return { product: i.product, ...(i.qty !== undefined || i.grams ? { packs: i.qty, pack: i.pack ?? 'piece' } : {}), cost_kes: kwa && all.length === 1 ? findNumbers(kwa[1] ?? '')[0]?.value : undefined, ...(i.grams ? { grams: i.grams } : {}) };
    }));
    return call('record_purchase', { supplier: nameAfter(text, /(kutoka kwa|kutoka|\bfrom)\s+/i, vocab) ?? undefined, lines, transport_kes: side(/usafiri|transport|boda|nauli/), fees_kes: side(/ushuru|fee/), method: payMethod(t) });
  }
  const paid = t.match(/^(?:we |i )?(?:lipa|nime(?:m|wa)?lipa|tume(?:m|wa)?lipa|paid|pay)\s+(?:to\s+)?([a-z]+)/)?.[1];
  const seller = paid && paid.length > 2 ? opts.suppliers?.find((x) => x.toLowerCase().split(/\s+/).some((w) => w === paid)) : undefined;
  if (seller && last) return call('pay_supplier', { supplier: seller, amount_kes: last.value, method: payMethod(t) === 'mpesa' ? 'mpesa' : 'cash' });
  if (/(lipa|nimemlipa|nimelipa|\bpaid\b|\bpay\b)\s+(msambazaji|supplier)/.test(t) && last) return call('pay_supplier', { supplier: nameAfter(text, /(msambazaji|supplier)\s+/i, vocab) ?? '', amount_kes: last.value, method: payMethod(t) });

  if (/(matumizi|\bexpenses?\b|\bspent\b|(nime|tume|ame)tumia\b|tumelipa|nimelipa|we paid|i paid|^paid\b)/.test(t) && last) return call('record_expense', { category: EXPENSES.find(([re]) => re.test(t))?.[1] ?? 'other', amount_kes: last.value, note: text.replace(/^(matumizi|expenses?)\s*:?\s*/i, '') });
  if (/(amelipa|ameleta|\bpaid\b|payment from|\bgave (me|us)\b|\b(received|got)\b.*\bfrom\b|(nime|tume)pokea)/.test(t) && last && !productIn(t, vocab)) return call('record_payment', { customer: nameBefore(text, /\s(amelipa|ameleta|paid|gave (me|us))\b/i) ?? nameAfter(text, /\b(from|kutoka kwa|kutoka)\s+/i, vocab) ?? '', amount_kes: last.value, method: payMethod(t) === 'mpesa' ? 'mpesa' : 'cash' });

  if (/(\boda\b|\border\b)/.test(t)) {
    const when = t.match(/\bsaa\b.*$/)?.[0] ?? t.match(/\b\d{1,2}\s?(am|pm)\b/)?.[0] ?? '';
    const tod = when ? parseTimeOfDay(when, opts.hours) : null;
    const its = parseItems(t.replace(/\bsaa\b.*$/, '').replace(/^.*?\b(oda|order)\b\s*(ya|of|for)?/, ''), vocab);
    return call('create_order', {
      customer: nameAfter(text, /\s(kwa|for)\s+(?=\D)/i, vocab) ?? '', items: its.map(({ product, unit, qty, grams }) => ({ product, unit, qty: qty ?? 1, ...(grams ? { grams } : {}) })),
      date: addDays(businessDay(now), dayOffset(t, now) ?? 0), time: tod ? `${String(tod.hour).padStart(2, '0')}:${String(tod.minute).padStart(2, '0')}` : undefined, delivery: /(peleka|deliver)/.test(t),
    });
  }
  // A crate is sold only at a crate's price, never as one piece.
  const its = items().filter((i) => i.product).map(({ pack, ...i }) => (pack && !i.unit ? { ...i, unit: 'crate' as const } : i));
  // "Mama Achieng owes 300" may be the whole debt or a new one, so only fruit is written from "owes".
  if (/\b(deni|credit|debt|mkopo|kopesha|(a|wa|ame|wame|ali|ana)kopa)\b/.test(t) || (its.length && (LATER.test(t) || /\bowes?\b/.test(t)))) {
    if (!its.length && !last && /(\bpaid\b|lipa)/.test(t)) return call('unknown', { text });
    const who = nameAfter(text, /(deni\s+(ya|la|kwa)|credit\s+(for|to)|mkopo\s+(wa|kwa)|kopesha)\s+(?!(kwa|for|to)\b)/i, vocab) ?? nameBefore(text, /\s(took|takes|has taken|amechukua|anachukua|bought|amenunua|amekopa|anakopa|alikopa|owes?)\b/i)
      ?? nameAfter(text, /\b(to|for|give|gave|given|kwa|nimempa|mpe|nimemuuzia)\s+(?!(cash|credit|deni|debt|mkopo)\b)/i, vocab) ?? '';
    return call('add_debt', { customer: /^(a|an|the|my|one|some|mteja|customer)\b/i.test(who) ? '' : who, ...(its.length ? { items: its, ...saidPrice(t, nums, its) } : { amount_kes: last?.value }) });
  }
  if (buyer && its.length) return call('record_sale', { items: its, method: payMethod(t), customer: buyer, ...saidPrice(t, nums, its) });
  const sold = /((nime|tume|ame|wame)uz(a|ia)\b|\bsold\b|\buza\b|\bsell\b|\bsale\b|\bmauzo\b)/.test(t);
  // "Two heaps of mango, cash" is a sale. With a word that is not understood it may be something else: say it back first.
  const lost = t.split(/,(?!\d{3})|\b(?:and|na|plus)\b/).some((x) => findNumbers(x).length > 0 && !parseItems(x, vocab).length && !plain(x, vocab));
  if (its.length && (nums.length || its.some((i) => i.grams) || sold)) return call('record_sale', { items: its, method: payMethod(t), ...saidPrice(t, nums, its), ...((sold && !lost) || plain(t, vocab) ? {} : { unsure: true }) });
  return call('unknown', { text });
}
const PLAIN = /^(\||and|na|plus|of|an?|the|ya|za|la|wa|cha|vya|kwa|for|at|@|by|on|with|in|each|apiece|per|every|kila|cash|taslimu|m-?pesa|pesa|till|lipa|bob|ksh|kes|shillings?|shilingi|today|leo|now|sasa|please|tafadhali|just|more|tena|tu|ripe|big|small|fresh|andika|weka|rekodi|record|write|add|put|enter|ok|okay|customer|mteja|wateja|to)$/;
/** Whether every word is part of a sale: numbers, fruit, units, how it was paid. */
export function plain(t: string, vocab: Vocab[]): boolean {
  const toks = tokenize(t);
  const nums = findNumbers(t);
  let known = 0;
  return toks.every((w, i) => {
    const p = productAt(toks, i, vocab);
    if (p) known = Math.max(known, p.end);
    return i < known || PLAIN.test(w) || PART.test(w) || !!pick(UNIT, w) || !!pick(PACK, w) || nums.some((n) => i >= n.start && i < n.end) || /salad|saladi|matunda|fruit|mix/.test(w);
  });
}
/** The money said with a sale: "one watermelon for 250", "ten mangoes at 25 each". */
function saidPrice(t: string, nums: NumHit[], its: SpokenItem[]): { said_kes?: number } {
  const i = its[0];
  const n = nums[nums.length - 1];
  const toks = tokenize(t);
  const prices = nums.filter((x) => ['for', 'kwa', 'at', '@'].includes(toks[x.start - 1] ?? ''));
  if (prices.length !== 1 || !i || !n || its.some((x) => x.money || x.each_kes) || !['for', 'kwa', 'at', '@'].includes(toks[n.start - 1] ?? '')) return {};
  const rest = toks.slice(n.end).join(' ');
  if (!/^((bob|ksh|kes|shillings?|shilingi)\b ?)?((each|apiece|per|a|every|kila|moja|cash|by|on|m-?pesa|taslimu|deni|credit|kwa|today|leo)\b.*)?$/.test(rest)) return {};
  const each = toks[n.start - 1] === 'at' || toks[n.start - 1] === '@' || /\b(each|apiece|per|every|kila|moja)\b/.test(rest);
  if (each && its.length > 1) return {};
  return { said_kes: Math.round(n.value * (each ? (i.grams ? i.grams / 1000 : i.qty ?? 1) : 1)) };
}
export function productIn(t: string, vocab: Vocab[]): string | null {
  const toks = tokenize(t);
  for (let i = 0; i < toks.length; i++) { const p = productAt(toks, i, vocab); if (p) return p.name; }
  return null;
}
