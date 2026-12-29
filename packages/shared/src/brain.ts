// The Fruit Agent's short memory: what was just said gives "it", "her", "the same" and "make it five" their meaning, and
// one breath can hold several tasks. Pure words in, tool calls out; `tools.ts` does the work.
import { clean, nameIn, whenOf } from './intent-more';
import { BASE_VOCAB, parseAmount, parseIntent, parseItems, payMethod, plain, productIn, type Known, type Parsed, type ToolCall } from './intent';
import type { Focus } from './proactive';
import { findNumbers } from './swnum';

const MINUTE = 60_000;
/** How long "it" and "her" keep their meaning, and how long the last thing written can be changed by a word. */
export const FOCUS_FOR = 10 * MINUTE;
const VERB = String.raw`(?:(?:i|we|please|also)\s+)*(?:have\s+|has\s+)?(?:sold|sell|bought|paid|pay|remind|book|schedule|add|mark|lower|open|show|tell|message|give|gave|set|change|record|write|cancel|move|close|remember|threw|counted|received|made|make|what|who|how|lock|stop|let|undo|nimeuza|tumeuza|nimenunua|tumenunua|nimelipa|nikumbushe|niambie|ongeza|weka|punguza|fungua|funga|mpe|mwambie|tupa|nimetupa|nimehesabu|nimetengeneza|kumbuka|panga|futa|nani|nini)\b`;
const WHOLE = /^(please |tafadhali )?(remember|note|keep in mind|kumbuka|tell (?!me)|message|text|whatsapp|write to|mwambie|waambie|tuma ujumbe)/i;
/** One breath cut into its tasks: "sold two heaps of mango, then remind me to buy ice tomorrow". Kept whole when a part is not understood alone. */
export function splitTasks(input: string, knows: (part: string) => boolean): string[] {
  const text = input.trim();
  if (WHOLE.test(text) || /\b(Confirmed|Imethibitishwa)\b/i.test(text)) return [text];
  const cut = (s: string, re: RegExp) => s.split(re).map((x) => x.trim().replace(/^[,;\s]+|[,;\s]+$/g, '')).filter(Boolean);
  const hard = cut(text, /(?:[.;!?\n]+\s+|,?\s+(?:and then|then|after that|kisha|halafu|alafu|baada ya hapo)[,\s]+)/i);
  // A question keeps its mark, which says that it is one.
  const parts = hard.map((p) => (text.includes(`${p}?`) ? `${p}?` : p)).flatMap((p) => { const soft = cut(p, new RegExp(String.raw`(?:,|\s)+(?:and|also|plus|na|pia)\s+(?:also\s+|pia\s+)?(?=${VERB})|,\s*(?=${VERB})`, 'i')); return soft.length > 1 && soft.every(knows) ? soft : [p]; });
  return parts.length > 1 && parts.every(knows) ? parts.slice(0, 8) : [text];
}

type Args = Record<string, any>;
/** The same call with another amount: the number of the one thing in it, or its money. */
function withAmount(c: ToolCall, text: string, o: Known): ToolCall | null {
  const a = c.args as Args;
  const n = parseAmount(text, o.vocab);
  const money = findNumbers(text)[0]?.value;
  if (c.tool === 'book_event' || c.tool === 'move_event') {
    const at = whenOf(text, o.now ?? new Date());
    return at ? { tool: 'move_event', args: { event: a.title ?? a.event, ...(/today|tomorrow|leo|kesho|day\b|juma|alhamisi|ijumaa|\d(st|nd|rd|th)|tarehe/i.test(text) ? { date: at.starts_on } : {}), ...(at.start_time ? { time: at.start_time } : {}), ...(at.repeat === 'none' ? {} : { repeat: at.repeat, repeat_every: at.repeat_every }) } } : null;
  }
  if (!n && money === undefined) return null;
  if (n?.product) return null;
  const amount = n?.grams !== undefined ? { grams: n.grams, qty: undefined } : { qty: n?.qty };
  const strip = (x: Args) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined));
  if (a.items?.length === 1 && (n?.qty !== undefined || n?.grams !== undefined)) return { tool: c.tool, args: strip({ ...a, said_kes: undefined, agreed_kes: undefined, items: [strip({ ...a.items[0], money: undefined, ...amount, ...(n.grams !== undefined ? { unit: 'weight' } : {}) })] }) };
  if (a.lines?.length === 1 && n) return { tool: c.tool, args: { ...a, lines: [strip(c.tool === 'record_purchase' ? { ...a.lines[0], ...(n.grams !== undefined ? { grams: n.grams } : { packs: n.qty }), ...(n.pack ? { pack: n.pack } : {}) } : { ...a.lines[0], ...(n.grams !== undefined ? { grams: n.grams, counted: undefined } : { counted: n.qty }) })] } };
  for (const k of ['amount_kes', 'price_kes', 'cost_kes', 'counted_cash', 'count'] as const) if (a[k] !== undefined && money !== undefined) return { tool: c.tool, args: { ...a, [k]: Math.round(money) } };
  return a.product && n ? { tool: c.tool, args: strip({ ...a, ...(c.tool === 'count_received' ? (n.grams !== undefined ? { grams: n.grams, counted: undefined } : { counted: n.qty }) : amount) }) } : null;
}
const METHODS = /^(?:it was |by |with |on |kwa |ilikuwa )?(m-?pesa|cash|credit|taslimu|deni)$/;
/** "No, five", "it was M-Pesa", "for Mama Achieng", "bananas, not mangoes": the last thing written, put right. */
function correction(t: string, text: string, o: Known, f: Focus): ToolCall | null {
  const c = f.call;
  if (!c) return null;
  const fix = (x: ToolCall | null): ToolCall | null => (x ? (x.tool === 'move_event' ? x : { tool: 'correct_last', args: { tool: x.tool, args: x.args } }) : null);
  const a = c.args as Args;
  const m = t.match(/^(?:(no|nope|sorry|actually|wait|oops|hapana|samahani|la|pole)[,.\s]+)?(?:(i (?:meant|mean|said)|make (?:it|that|them)|change (?:it|that|them) to|it was|it is|it'?s|they were|there were|(?:it )?should be|nilimaanisha|fanya|iwe|ziwe|yawe|ni|ilikuwa|zilikuwa|yalikuwa)\s+)?(.+)$/)!;
  const lead = !!m[1] || !!m[2];
  const rest = m[3]!.trim();
  const way = rest.match(METHODS)?.[1];
  if (way && a.method !== undefined || way && ['record_sale', 'record_payment', 'pay_supplier', 'record_purchase'].includes(c.tool)) { const method = payMethod(way); return method === (a.method ?? 'cash') ? null : fix({ tool: c.tool, args: { ...a, method } }); }
  const who = nameIn(rest, o.customers);
  if (who && /^(?:it was |it is |that was )?(?:for|to|ya|wa|kwa|by)\s/.test(t) && !findNumbers(rest).length && !productIn(rest, o.vocab ?? BASE_VOCAB) && ['record_sale', 'add_debt', 'create_order', 'describe_payment'].includes(c.tool)) return fix({ tool: c.tool, args: { ...a, customer: who } });
  if (!lead) return null;
  if (who && a.customer !== undefined && !findNumbers(rest).length) return fix({ tool: c.tool, args: { ...a, customer: who } });
  const only = rest.replace(/[,\s]+(?:not|si|sio)\s+.+$/, '');
  const its = parseItems(only, o.vocab).filter((i) => i.product);
  if (its.length && a.items?.length === 1) return fix({ tool: c.tool, args: { ...a, said_kes: undefined, items: its.map((i) => clean({ ...a.items[0], ...clean(i) })) } });
  if (its.length === 1 && a.product) return fix({ tool: c.tool, args: { ...a, product: its[0]!.product, ...(its[0]!.qty !== undefined ? { qty: its[0]!.qty } : {}) } });
  return fix(withAmount(c, only, o)) ?? (text ? null : null);
}
const AGAIN = /^(same again|the same( again| thing)?|again|do (it|that) again|repeat( that| it)?|once more|tena|rudia|vile vile|ile ile)$/;
const ONE_MORE = /^(another( one)?|one more|(na )?nyingine( moja)?|moja (zaidi|tena))$/;

/** What a sentence means now, after what was just said. */
export function interpret(input: string, o: Known = {}): Parsed {
  const now = o.now ?? new Date();
  const f: Focus = o.focus && now.getTime() - (o.focus.at ?? 0) < FOCUS_FOR ? o.focus : {};
  const opts: Known = { ...o, focus: f };
  // "Order 1041" is TM-1041.
  let text = input.trim().replace(/\b(order|oda)\s+(?:number\s+|no\.?\s+|namba\s+|#)?(\d{4}[a-z]?)\b/gi, '$1 TM-$2');
  const t = text.toLowerCase().replace(/\s+/g, ' ').replace(/[.!?]+$/, '');
  const vocab = o.vocab ?? BASE_VOCAB;
  const lang = parseIntent(text, { ...opts, focus: undefined }).lang;
  const as = (tool: string, args: Args): Parsed => ({ call: { tool, args }, lang });
  const said = parseItems(t, vocab).filter((i) => i.product);

  // The answer to "What did they buy?"
  if (f.txn) {
    if (/^(i )?(don'?t|do not) know|^(later|not now|skip|ask me later|leave it|baadaye|sijui|acha( kwanza)?|si sasa)\b/.test(t)) return as('later', {});
    const payer = nameIn(text, o.customers);
    if (t.split(' ').length <= 7 && /^(?:(?:it|that)(?:'s| is| was)\s+|for\s+|ni\s+|ilikuwa\s+|ya\s+)*(?:(?:his|her|their|the|a|an|old|paying|kulipa|la)\s+)*(?:[\w' ]+?\s+)?(?:debt|deni|balance)(?:\s+(?:lake|yake|la\s.+))?$/.test(t) && !said.length && !nameIn(text, o.staff)) return as('match_payment', { code: f.txn, customer: payer ?? f.customer });
    // Nothing but fruit, how many, and who bought it: that is the answer. Any other word makes it another task.
    const rest = (payer ? t.replace(payer.toLowerCase(), ' ') : t).replace(/\b(she|he|they|it|that|was|were|is|for|bought|took|got|some|only|just|yalikuwa|alinunua|walinunua|amenunua|wamenunua|alichukua|amechukua|ilikuwa|zilikuwa|ni|tu|yeye)\b/g, ' ').trim();
    if (said.length && !said.some((i) => i.pack) && !/^(i |we )?(just )?bought\b/.test(t) && plain(rest, vocab) && !/\b(cash|taslimu|credit|deni|record|write|andika)\b|\?/.test(t)) return as('describe_payment', { code: f.txn, items: said.map(clean), ...(payer ? { customer: payer } : {}) });
    if (/^(the |her |his |their )?(usual|kawaida( yake)?)$/.test(t) && f.customer) return as('sell_usual', { customer: f.customer, method: 'mpesa' });
  }
  if (f.call && /^((put|take) (it|that|them) back|go back|as it was|rudisha( hiyo| hilo)?|irudishe|kama ilivyokuwa)$/.test(t)) return as('undo_last_action', {});
  if (f.tool === 'buying_plan' && /^(send|order|text|whatsapp|tuma|agiza|mtumie)\b/.test(t) && nameIn(text, o.suppliers)) return as('message_supplier', { supplier: nameIn(text, o.suppliers) });
  if (f.tool === 'get_price' && f.product && /^(make|change|set|put|iwe|weka|fanya|badilisha)\b/.test(t) && !said.length && findNumbers(t).length === 1) return as('set_price', { item: f.product, price_kes: Math.round(findNumbers(t)[0]!.value) });
  if (f.call) {
    if (AGAIN.test(t)) return as(f.call.tool, f.call.args);
    if (ONE_MORE.test(t)) { const a = f.call.args as Args; return as(f.call.tool, a.items ? { ...a, said_kes: undefined, items: a.items.map((i: Args) => ({ ...i, ...(i.grams ? {} : { qty: 1 }) })) } : a.qty !== undefined ? { ...a, qty: 1 } : a); }
    const same = text.match(/^(?:and )?(?:the )?same (?:thing )?(?:for|to|with)\s+(.+)$/i) ?? text.match(/^(?:hivyo hivyo|vile vile|pia)\s+(?:kwa|na)\s+(.+)$/i) ?? text.match(/^(?:and|na)\s+(.+?)\s+(?:too|as well|pia)$/i);
    const other = same && (nameIn(same[1]!, o.customers) ?? (/^[A-Z]/.test(same[1]!) ? same[1] : undefined));
    if (other && !parseItems(same![1]!.toLowerCase(), vocab).some((i) => i.product)) return as(f.call.tool, { ...f.call.args, customer: other });
    const more = t.match(/^(?:and|also|plus|na|pia)\s+(.+)$/)?.[1];
    if (more && said.length && !new RegExp(`^${VERB}`).test(more)) {
      const a = f.call.args as Args;
      if (a.items) return as(f.call.tool, { ...a, said_kes: undefined, agreed_kes: undefined, unsure: undefined, items: said.map(clean) });
      if (f.call.tool === 'record_spoilage') return as('record_spoilage', { ...a, product: said[0]!.product, qty: said[0]!.qty, grams: said[0]!.grams });
      if (f.call.tool === 'record_stock_count') return as('record_stock_count', { lines: said.map((i) => ({ product: i.product, ...(i.grams !== undefined ? { grams: i.grams } : { counted: i.qty }) })) });
      if (f.call.tool === 'record_purchase') return as('record_purchase', { ...a, lines: said.map((i) => ({ product: i.product, packs: i.qty, pack: i.pack ?? 'piece', ...(i.grams !== undefined ? { grams: i.grams } : {}) })) });
    }
    const right = correction(t, text, opts, f);
    if (right) return { call: right, lang };
  }

  // "Her", "him", "them": the person talked about last. "It": the order, the event or the fruit.
  const whom = f.who ? f[f.who] : undefined;
  if (whom && !nameIn(text, [...(o.customers ?? []), ...(o.suppliers ?? []), ...(o.staff ?? [])]) && f.who !== 'staff') {
    if (f.who === 'customer' && (/\b(how much|what)\b.*\b(he|she|they)\b.*\bowe|\b(his|her|their) (debt|balance)\b|^(ana|wana)daiwa ngapi|^deni lake\b/.test(t))) return as('find_customer', { query: whom });
    text = text.replace(/\b(his|her|their)\s+(?=(phone|number|limit|birthday|usual|debt|balance|order)\b)/i, `${whom}'s `).replace(/\b(him|her|them|he|she|they|that customer|that supplier|mteja huyo|yeye)\b(?!\s+(are|were|is|was)\s+(spoil|rotten|finish|left))/i, whom).replace(/^(mkumbushe|mwambie)\b(?!\s+[A-Z])/i, `$1 ${whom}`);
  }
  if (f.order && !/\btm-/i.test(text) && /\b(it|that|the order|oda hiyo)\b|^(ime|ame)/i.test(text) && /\b(packed|deliver(ed|y)?|collected|picked up|on the way|paid|cancel|imepakiwa|imefika|imepelekwa|imelipwa|imechukuliwa|njiani)\b/i.test(text)) text = `${text.replace(/\b(it|that|the order|oda hiyo)\b/i, f.order)}${text.match(/\b(it|that|the order|oda hiyo)\b/i) ? '' : ` ${f.order}`}`;
  if (f.event && ['book_event', 'move_event', 'list_events', 'finish_event'].includes(f.tool ?? '')) {
    if (/^(it'?s |it is |that'?s )?(done|finished|tayari|imekamilika|nimemaliza)$/.test(t)) return as('finish_event', { event: f.event });
    if (/^(cancel|delete|remove|futa|ondoa|ghairi) (it|that|hiyo|hilo)$/.test(t)) return as('cancel_event', { event: f.event });
  }
  // "Lower the mangoes to 20" is a mark-down; "their price" is the price of the fruit just named.
  if (f.product && !productIn(t, vocab)) text = text.replace(/\b(their|its)\s+price\b/i, `the price of the ${f.product.toLowerCase()}`);
  if (/^(lower|reduce|cut|drop|bring down)\s/i.test(text) && !/\b(price|percent|limit)\b|%/i.test(text) && findNumbers(t).length) text = text.replace(/^(lower|reduce|cut|drop|bring down)\s+/i, 'mark down ');
  if (f.product && !productIn(t, vocab) && /\b(it|them|they|those|these|that|hizo|hiyo|zile|zake|how many|ngapi)\b/.test(t) && /\b(left|remain(ing)?|price|cost|mark|lower|reduce|spoil(ed|t)?|rotten|zimebaki|imebaki|bei|punguza|zimeoza|imeoza|sold|sell)\b/.test(t)) text = /\b(it|them|they|those|these|hizo|hiyo|zile)\b/i.test(text) ? text.replace(/\b(it|them|they|those|these|hizo|hiyo|zile)\b/i, `the ${f.product.toLowerCase()}`) : `${text.replace(/\?$/, '')} ${f.product.toLowerCase()}?`;

  const p = parseIntent(text, opts);
  // What the sentence left out and the talk already said: "Amelipa mia mbili", "remind her".
  const a = p.call.args as Args;
  if (a.customer === '' && f.customer && f.who === 'customer') return { ...p, call: { ...p.call, args: { ...a, customer: f.customer } } };
  if (a.supplier === '' && f.supplier) return { ...p, call: { ...p.call, args: { ...a, supplier: f.supplier } } };
  if (a.product === '' && f.product) return { ...p, call: { ...p.call, args: { ...a, product: f.product } } };
  return p;
}
