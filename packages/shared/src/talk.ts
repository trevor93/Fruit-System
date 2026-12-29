// One turn of a talk with the Fruit Agent, the same in the chat and in a live session: what was said, what it does about
// it, what it answers, and what it is waiting to hear. Pure, so whole conversations are tested without a phone.
import { interpret, splitTasks } from './brain';
import { greet } from './briefs';
import type { Card, StickerId } from './cards';
import type { Actor } from './engine';
import { eventsFor, logAgent, ringsFor } from './engine';
import { answerTo, BASE_VOCAB, parseItems, pick, UNIT, type Known, type ToolCall, type Waiting } from './intent';
import { nameIn } from './intent-more';
import type { Chip, Focus, Fx } from './proactive';
import { findNumbers, tokenize } from './swnum';
import { aboutCall, READ_ONLY, runTool, vocabOf } from './tools';
import type { FruitData, Lang } from './types';

export interface Talk {
  focus: Focus;
  /** It asked for a yes before writing this. */ confirm?: ToolCall;
  /** It asked for one amount, or for a day and time. */ next?: Waiting;
  /** It asked which one was meant. */ ask?: ToolCall;
}
export interface Said { text: string; lang: Lang; card?: Card; sticker?: StickerId; chips?: Chip[]; confirm?: ToolCall; fx?: Fx; tool?: string; wrote?: boolean; /** Nothing here could understand it: `q` may go to the business's own Hermes. */ unknown?: string }
export interface TalkCtx { actor: Actor; lang: Lang; now: Date }
export interface Turn { data: FruitData; said: Said[]; talk: Talk }

const YES = /^(yes|yeah|yep|yup|ok|okay|sure|correct|right|exactly|do it|go ahead|please do|that'?s (right|it|correct)|ndiyo|ndio|naam|eeh?|sawa|haya|fanya|ni kweli|endelea)([,\s]+(please|yes|do it|record it|write it|go ahead|sawa|fanya|tafadhali|ndiyo|sure|thanks?|thank you|asante))*$/i;
const NO = /^(no|nope|nah|cancel|do not|don'?t|stop|never mind|hapana|la|acha|usifanye|ghairi|achana nayo)([,\s]+(thanks?|thank you|please|cancel|stop|don'?t|asante|acha))*$/i;
const L = (lang: Lang, en: string, sw: string) => (lang === 'sw' ? sw : en);

export const knownOf = (d: FruitData, c: TalkCtx, focus?: Focus): Known => ({
  now: c.now, vocab: vocabOf(d), hours: d.businesses[0]?.opening_hours, suppliers: d.suppliers.map((x) => x.name), staff: c.actor.role === 'owner' ? d.staff.map((x) => x.name) : [], customers: d.customers.flatMap((x) => (x.nickname ? [x.name, x.nickname] : [x.name])),
  events: [...new Set(eventsFor(d, c.actor).concat(ringsFor(d, c.actor.id)).map((e) => e.title))], focus,
});

/** Run one call and remember what it was about. */
export function runCall(d: FruitData, call: ToolCall, talk: Talk, c: TalkCtx, x: { confirmed?: boolean; lang?: Lang } = {}): Turn {
  const lang = x.lang ?? c.lang;
  const r = runTool(d, call.tool, call.args, { actor: { ...c.actor, kind: 'assistant' }, lang, now: c.now, confirmed: x.confirmed, focus: talk.focus });
  const wrote = r.ok && r.data !== d;
  const about = r.ok || r.about || r.confirm ? aboutCall(call, r) : {};
  // A question back is no new subject: "it" still means what it did.
  const focus: Focus = { ...talk.focus, ...about, ...(r.confirm ? { call: talk.focus.call } : {}), at: c.now.getTime() };
  const data = wrote && !READ_ONLY.has(call.tool) && r.text ? logAgent(r.data, { ...c.actor, kind: 'assistant', now: c.now.toISOString() }, call.tool, call.args, r.text) : r.data;
  return {
    data, talk: { focus, confirm: r.confirm ? call : undefined, next: r.next, ask: r.ask && !r.next ? call : undefined },
    said: [{ text: r.text, lang, card: r.card, sticker: r.sticker, chips: r.chips, confirm: r.confirm ? call : undefined, fx: r.fx, tool: r.ok ? call.tool : undefined, wrote }],
  };
}

/** "Which one?" answered with a name, a fruit, or how it is sold: the same call, with the gap filled. */
function filled(call: ToolCall, text: string, d: FruitData, o: Known): ToolCall | null {
  const a = call.args as Record<string, any>;
  const words = tokenize(text);
  if (words.length > 7) return null;
  const vocab = o.vocab ?? BASE_VOCAB;
  const fruit = parseItems(text.toLowerCase(), vocab).find((i) => i.product);
  const unit = words.map((w) => pick(UNIT, w)).find(Boolean);
  const item = a.items?.[0] ?? a.lines?.[0];
  const put = (x: object) => (a.items ? { ...a, items: [{ ...item, ...x }, ...a.items.slice(1)] } : { ...a, lines: [{ ...item, ...x }, ...a.lines.slice(1)] });
  if (fruit && item && !item.product) return { ...call, args: put({ product: fruit.product, ...(fruit.qty !== undefined && item.qty === undefined && a.items ? { qty: fruit.qty } : {}) }) };
  if (fruit && 'product' in a && !a.product) return { ...call, args: { ...a, product: fruit.product, ...(fruit.qty !== undefined && a.qty === undefined && 'qty' in a ? { qty: fruit.qty } : {}) } };
  if (unit && item?.product && a.items) { const n = findNumbers(text)[0]?.value; return { ...call, args: put({ unit, ...(n && n >= 10 ? { each_kes: n } : {}) }) }; }
  if (item?.product && a.items && item.qty === undefined && !item.grams && findNumbers(text)[0]) return { ...call, args: put({ qty: findNumbers(text)[0]!.value }) };
  if (item?.product && a.items && findNumbers(text)[0] && item.unit) return { ...call, args: put({ each_kes: findNumbers(text)[0]!.value }) };
  if (unit && 'item' in a) return { ...call, args: { ...a, unit } };
  const customer = nameIn(text, o.customers); const staff = nameIn(text, o.staff); const supplier = nameIn(text, o.suppliers); const event = nameIn(text, o.events);
  const wants = (k: string) => k in a || (a[k] === undefined && (call.tool.includes(k) || (k === 'staff' && call.tool === 'close_day')));
  if (customer && wants('customer')) return { ...call, args: { ...a, customer } };
  if (supplier && wants('supplier')) return { ...call, args: { ...a, supplier } };
  if (staff && wants('staff')) return { ...call, args: { ...a, staff } };
  if (event && /event/.test(call.tool)) return { ...call, args: { ...a, event } };
  // A name the book does not have yet, given when it asked for one.
  if ('customer' in a && !a.customer && /^[\p{L}' ]{2,40}$/u.test(text) && words.length <= 4 && !fruit) return { ...call, args: { ...a, customer: text.trim().replace(/\b\p{L}/gu, (x) => x.toUpperCase()) } };
  return null;
}

const EXAMPLES: Array<[string, string]> = [['What should I do now?', 'Nifanye nini sasa?'], ['What must sell today?', 'Nini kiuzwe leo?'], ['Who are my best customers?', 'Wateja wangu bora ni nani?']];
/** Not understood: say what it did hear, and offer what it could mean. */
function lost(d: FruitData, q: string, lang: Lang, talk: Talk, c: TalkCtx, o: Known): Turn {
  const say = (text: string, chips?: Chip[]): Turn => ({ data: d, talk: { ...talk, confirm: undefined, next: undefined, ask: undefined }, said: [{ text, lang, chips, unknown: q }] });
  const it = parseItems(q.toLowerCase(), o.vocab).find((i) => i.product);
  const who = nameIn(q, o.customers);
  if (/\b(not|did ?n[o']?t|do ?n[o']?t|never|sija\w+|hatuja\w+|siku\w+|hatuku\w+)\b/i.test(q) && it) return say(L(lang, 'All right, I write nothing.', 'Sawa, siandiki chochote.'));
  if (it?.qty) {
    const p = d.products.find((x) => x.name_en === it.product);
    const n = `${it.qty} ${(lang === 'sw' ? p?.name_sw : p?.name_en)?.toLowerCase() ?? it.product}`;
    const args = { product: it.product, qty: it.qty };
    return say(L(lang, `What happened to the ${n}?`, `Nini kilitokea kwa ${n}?`), [
      { label: L(lang, 'Sold, cash', 'Zimeuzwa, cash'), call: { tool: 'record_sale', args: { items: [{ product: it.product, qty: it.qty, ...(it.unit ? { unit: it.unit } : {}) }], method: 'cash' } } }, { label: L(lang, 'Spoiled', 'Zimeoza'), call: { tool: 'record_spoilage', args } },
      { label: L(lang, 'Given away', 'Zimegawiwa'), call: { tool: 'record_spoilage', args: { ...args, kind: 'give' } } }, { label: L(lang, 'Counted', 'Zimehesabiwa'), call: { tool: 'record_stock_count', args: { lines: [{ product: it.product, counted: it.qty }] } } }]);
  }
  const worker = nameIn(q, o.staff);
  const n = findNumbers(q.toLowerCase())[0]?.value;
  if (worker && n && n >= 50) return say(L(lang, `What was the KSh ${n.toLocaleString('en-KE')} to ${worker} for?`, `KSh ${n.toLocaleString('en-KE')} za ${worker} zilikuwa za nini?`), [{ label: L(lang, 'Wages', 'Mshahara'), call: { tool: 'record_expense', args: { category: 'wages', amount_kes: n, note: worker } } }, { label: L(lang, 'Transport', 'Usafiri'), call: { tool: 'record_expense', args: { category: 'transport', amount_kes: n, note: worker } } }, { label: L(lang, 'Something else', 'Kitu kingine'), call: { tool: 'record_expense', args: { category: 'other', amount_kes: n, note: worker } } }]);
  if (who) return { ...runCall(d, { tool: 'customer_story', args: { customer: who } }, talk, c, { lang }) };
  if (it) return runCall(d, { tool: 'get_stock', args: { product: it.product } }, talk, c, { lang });
  return say(L(lang, 'I did not catch that. Say it another way, or try one of these.', 'Sijaelewa. Sema kwa njia nyingine, au jaribu moja ya hizi.'), EXAMPLES.map(([en, sw]) => ({ label: L(lang, en, sw), say: L(lang, en, sw) })));
}

function one(d: FruitData, part: string, talk: Talk, c: TalkCtx): Turn {
  const o = knownOf(d, c, talk.focus);
  const p = interpret(part, o);
  // It answers in the language it was spoken to; one or two bare words keep the app's own.
  const lang: Lang = p.lang === 'sw' ? 'sw' : part.split(/\s+/).length > 2 ? 'en' : c.lang;
  const say = (text: string, x: Partial<Said> = {}): Turn => ({ data: d, talk: { focus: talk.focus }, said: [{ text, lang, ...x }] });
  switch (p.call.tool) {
    case 'greeting': { const g = greet(c.now, lang); return say(g.text, { sticker: g.sticker }); }
    case 'thanks': return say(L(lang, 'Any time.', 'Karibu sana.'), { sticker: 'thank_you' });
    case 'help': return say(L(lang, 'Tell me what happened and I write it down: "Sold three heaps of mango", "Bought two crates of mangoes for 3000", "Six mangoes spoiled". I also keep your calendar, your customers, your staff and your M-Pesa: "Remind me to buy ice every Monday at 5", "Do not let Asha sell on credit", "Who paid today?" Or ask: "What should I do now?"', 'Niambie kilichotokea nami naandika: "Nimeuza fungu tatu za embe", "Nimenunua kreti mbili za embe kwa elfu tatu", "Embe sita zimeoza". Pia nashika kalenda, wateja, wafanyakazi na M-Pesa yako: "Nikumbushe kununua barafu kila jumatatu saa kumi na moja asubuhi", "Asha asiuze kwa deni", "Nani amelipa leo?" Au uliza: "Nifanye nini sasa?"'));
    case 'later': return { ...say(L(lang, 'All right, I will ask you again later.', 'Sawa, nitakuuliza tena baadaye.')), talk: { focus: { ...talk.focus, txn: undefined } } };
    case 'start_close': return runCall(d, { tool: 'close_day', args: {} }, talk, c, { lang });
    case 'unknown': return lost(d, part, lang, talk, c, o);
    default: return runCall(d, p.call, talk, c, { lang });
  }
}

/** What someone said, done. */
export function talkTurn(d: FruitData, input: string, talk: Talk, c: TalkCtx): Turn {
  const q = input.trim();
  const word = q.replace(/[.!\s]+$/, '');
  const o = knownOf(d, c, talk.focus);
  const lang: Lang = interpret(q, o).lang === 'sw' ? 'sw' : c.lang;
  if (talk.confirm) {
    if (YES.test(word)) return runCall(d, talk.confirm, talk, c, { confirmed: true, lang });
    if (NO.test(word)) return { data: d, talk: { focus: talk.focus }, said: [{ text: L(lang, 'All right, nothing was written.', 'Sawa, sijaandika chochote.'), lang }] };
    // "No, make it four": the thing it asked about, changed before it is written.
    const p = interpret(q, { ...o, focus: { ...talk.focus, call: talk.confirm, txn: undefined, at: c.now.getTime() } });
    if (p.call.tool === 'correct_last') return runCall(d, p.call.args as unknown as ToolCall, talk, c, { lang });
  }
  if (!talk.next && !talk.ask && (YES.test(word) || NO.test(word))) return { data: d, talk, said: [{ text: YES.test(word) ? L(lang, 'Good. What is next?', 'Sawa. Nini kinafuata?') : L(lang, 'All right.', 'Sawa.'), lang }] };
  const amount = talk.next && answerTo(talk.next, q, o.vocab, c.now);
  if (amount) return runCall(d, amount, talk, c, { lang });
  if (talk.ask) { const x = filled(talk.ask, q, d, o); if (x && ['unknown', 'record_sale', 'get_stock', 'customer_story'].includes(interpret(q, o).call.tool)) return runCall(d, x, talk, c, { lang }); }
  let turn: Turn = { data: d, said: [], talk: { focus: talk.focus } };
  for (const part of splitTasks(q, (x) => !['unknown'].includes(interpret(x, o).call.tool))) {
    const next = one(turn.data, part, turn.talk, { ...c, now: new Date(c.now.getTime() + turn.said.length) });
    turn = { ...next, said: [...turn.said, ...next.said] };
  }
  return turn;
}
