// The sentences beyond the counter: the calendar, the staff, settings, customers and gifts, M-Pesa, messages, opening
// pages and keeping things in mind. English and Kiswahili → the same tool calls. Runs before the counter's own parser.
import { parseBooking } from './calendar';
import { findByName } from './fuzzy';
import { BASE_VOCAB, detectLang, EXPENSES, parseItems, payMethod, pinIn, productIn, title, type Known, type ToolCall } from './intent';
import { addDays, businessDay } from './money';
import type { Action } from './permissions';
import { findNumbers } from './swnum';
import { dayOffset } from './swtime';

const call = (tool: string, args: Record<string, unknown> = {}): ToolCall => ({ tool, args: Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined)) });
const COMMON = /^(mama|baba|mzee|shosh|bi|bwana|mr|mrs|demo|the|and|ya|wa|shop|office|traders|brokers)$/i;
const flat = (s: string) => ` ${s.toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `;
/** The name of the book that a sentence holds: whole first, else by a word only one of them has. */
export function nameIn(text: string, names: readonly string[] = []): string | undefined {
  const t = flat(text);
  const whole = names.filter((n) => t.includes(flat(n))).sort((a, b) => b.length - a.length)[0];
  if (whole) return whole;
  const by = names.filter((n) => flat(n).trim().split(' ').some((w) => w.length > 2 && !COMMON.test(w) && t.includes(` ${w} `)));
  return by.length === 1 ? by[0] : undefined;
}

const PERMS: Array<[RegExp, Action | 'all']> = [
  [/\b(everything|anything at all|kila kitu)\b/, 'all'], [/\b(on credit|credit|kukopesha|akopeshe|asikopeshe|kwa deni|give (out )?debts?|mkopo)\b/, 'debt_record'],
  [/\b(debt payments?|(take|collect|receive) (debts?|payments?)|kupokea (malipo|deni)|apokee malipo)\b/, 'debt_pay'], [/\b(profit|margins?|faida)\b/, 'see_profit'], [/\b(costs?|gharama)\b/, 'see_costs'], [/\b(reports?|ripoti)\b/, 'reports'],
  [/\b(expenses?|matumizi)\b/, 'expenses'], [/\b(suppliers?|wasambazaji)\b/, 'suppliers'], [/\b(m-?pesa)\b/, 'reconcile'], [/\b(settings?|mipangilio)\b/, 'settings'], [/\b(change|set|kubadilisha|abadilishe)\s+(the\s+)?(prices?|bei)\b/, 'prices'],
  [/\b(the |our |total )?(money|totals?|takings|sales figures?|income|pesa|mapato)\b/, 'see_money'], [/\b(count(ing)?( the)?( stock)?|kuhesabu|ahesabu|asihesabu)\b/, 'count'], [/\b(see |view |open )?(the )?(stock|stoo|stoki)\b/, 'stock'],
  [/\b(buy(ing)?|purchases?|kununua|anunue|asinunue|ununuzi)\b/, 'buy'], [/\b(spoiled|spoilage|waste|throw(ing)?( (fruit|things))? away|kutupa|yaliyooza|upotevu)\b/, 'spoil'], [/\b(cups?|juices?|salads?|vikombe|juisi)\b/, 'cups'],
  [/\b(assign|riders?|dereva)\b/, 'assign'], [/\b(orders?|oda)\b/, 'orders'], [/\b(customers?|wateja)\b/, 'customers'], [/\b(clos(e|ing)|kufunga|afunge|asifunge)\b/, 'close_own'], [/\b(sell(ing)?|sales|kuuza|auze|asiuze|mauzo)\b/, 'sell'],
];
export function permissionsIn(t: string): Array<Action | 'all'> {
  const out: Array<Action | 'all'> = [];
  let rest = t;
  // The longer phrase is taken out first, so "count the stock" is not also "stock", and "sell on credit" is only credit.
  for (const [re, a] of PERMS) if (re.test(rest)) { out.push(a); rest = rest.replace(a === 'debt_record' ? /\b(sell(ing)?|kuuza|auze|asiuze)?\s*(things )?(on credit|kwa deni)\b|\b(credit|kukopesha|akopeshe|asikopeshe|mkopo)\b/g : new RegExp(re.source, 'g'), ' '); }
  return out;
}
const DENY = /\b(do ?n[o']?t (let|allow|give)|stop|block|ban|remove|take away|not allowed|can ?no?t|can'?t|may not|must not|should ?n[o']?t|no longer|zuia|mzuie|usimruhusu|hawezi|haruhusiwi|mnyime|mkataze|asi[a-z]+|asiweze|mwondolee)\b/;
const ALLOW = /\b(let|allow|permit|can|may|should|give .* (access|permission)|ruhusu|mruhusu|aweze|anaweza|anaruhusiwa|mpe (ruhusa|uwezo|nafasi)|a(uze|one|nunue|hesabu|funge|kopeshe|pokee)\b)/;

const PAGES: Array<[RegExp, string]> = [
  [/^(today|home|leo|nyumbani|mwanzo)$/, 'leo'], [/^(sell|selling|sales|till|uza|mauzo)$/, 'uza'], [/^(stock|stoo|stoki)$/, 'stoo'], [/^(debts?|madeni|deni)$/, 'madeni'], [/^(buy|buying|purchases|nunua|ununuzi)$/, 'nunua'], [/^(spoiled|spoilage|waste|upotevu)$/, 'upotevu'],
  [/^(closing|close the day|kufunga|funga siku)$/, 'funga'], [/^(orders?|oda)$/, 'oda'], [/^(suppliers?|wasambazaji)$/, 'wasambazaji'], [/^(expenses?|matumizi)$/, 'matumizi'], [/^(m-?pesa|payments|malipo)$/, 'mpesa'], [/^(reports?|ripoti)$/, 'ripoti'],
  [/^(licen[cs]es?|leseni|permits?)$/, 'leseni'], [/^(customers?|wateja)$/, 'wateja'], [/^(staff|people|workers|team|wafanyakazi|permissions)$/, 'wafanyakazi'], [/^(settings?|mipangilio)$/, 'mipangilio'], [/^(posters?|printing|prints?|price list|price board|qr( code)?|mabango|orodha ya bei)$/, 'printables'],
  [/^(messages?|ujumbe)$/, 'outbox'], [/^(alerts?|notifications?|arifa)$/, 'arifa'], [/^(calendar|diary|kalenda|alarms?)$/, 'kalenda'],
];
const LICENCE: Array<[RegExp, string]> = [[/\b(scale|stamp|muhuri|mizani)\b/, 'scale_stamp'], [/\b(food (certificate|handler)|health|cheti)\b/, 'food_certificate'], [/\b(market licen[cs]e|leseni ya soko)\b/, 'market_licence'], [/\b(permit|business licen[cs]e|licen[cs]e|leseni|kibali)\b/, 'business_permit'], [/\b(hygiene|usafi)\b/, 'hygiene_check'], [/\b(price board)\b/, 'price_board'], [/\b(stall rent|rent|kodi)\b/, 'stall_rent']];
const period = (t: string, other = 'today') => (/\b(month|mwezi)\b/.test(t) ? 'month' : /\b(week|wiki)\b/.test(t) ? 'week' : /\b(yesterday|jana)\b/.test(t) ? 'yesterday' : /\b(today|leo)\b/.test(t) ? 'today' : other);
const PHONE = /(?:\+?254|0)\s?[17](?:[\s-]?\d){8}\b/;
const clock = (s: string, now: Date) => { const b = parseBooking(`x at ${s.trim()}`, now) ?? parseBooking(`x ${s.trim()}`, now); return b?.start_time ?? undefined; };
const booking = (text: string, now: Date, who?: string): ToolCall => {
  const b = parseBooking(text, now);
  const wake = /\b(wake|niamshe)\b/i.test(text);
  if (!b) { const at = wake ? whenOf(text.replace(/^.*?\b(?:wake (?:me|us)(?: up)?|niamshe)\b/i, '').trim(), now) : undefined; return at ? wakeUp(call('book_event', { title: detectLang(text.toLowerCase()) === 'sw' ? 'Amka' : 'Wake up', date: at.starts_on, time: at.start_time ?? undefined, ...(at.repeat === 'none' ? {} : { repeat: at.repeat, repeat_every: at.repeat_every }), who }), now) : call('book_event', { title: '' }); }
  // "Nikumbushe ninunue barafu" is written down as "Kununua barafu".
  const mine = detectLang(text.toLowerCase()) === 'sw' ? b.title.replace(/^Ni([a-z]{2,})e\b/, 'Ku$1a') : b.title;
  return call('book_event', { title: mine, ...(b.vague ? {} : { date: b.starts_on }), time: b.start_time ?? undefined, ...(b.repeat === 'none' ? {} : { repeat: b.repeat, repeat_every: b.repeat_every }), ...(b.alarm_before ? { remind_before: b.alarm_before } : {}), who });
};

/** Nobody is woken at four in the afternoon. */
function wakeUp(c: ToolCall, now: Date): ToolCall {
  const time = c.args.time as string | undefined;
  if (!time || time < '13:00' || time > '16:59') return c;
  const early = `${String(Number(time.slice(0, 2)) - 12).padStart(2, '0')}${time.slice(2)}`;
  const today = businessDay(now);
  return { ...c, args: { ...c.args, time: early, date: c.args.date === today ? addDays(today, 1) : c.args.date } };
}

export function readMore(input: string, o: Known): ToolCall | null {
  const text = input.trim().replace(/\s+/g, ' ');
  const t = text.toLowerCase().replace(/[.!?]+$/, '');
  const now = o.now ?? new Date();
  const vocab = o.vocab ?? BASE_VOCAB;
  const nums = findNumbers(t);
  const last = nums[nums.length - 1]?.value;
  const question = /\?\s*$/.test(text) || /^(what|who|how|when|which|is|are|do|does|did|can|has|have|nini|nani|lini|je|ngapi)\b(?! not| ?n[o']?t\b|'t)|\b(nini|nani|ngapi|gani|lini)$/.test(t);
  const person = nameIn(text, o.staff);
  const customer = nameIn(text, o.customers);

  // A whole M-Pesa message.
  if (/\b[A-Z0-9]{10}\b\.?\s*(Confirmed|Imethibitishwa)/i.test(text)) return call('read_mpesa', { sms: input });

  // ── Keeping in mind ──
  const keep = text.match(/^(?:please |tafadhali )?(?:remember|keep in mind|note|kumbuka|kariri|weka akilini)(?: that| kwamba| kuwa| kua|,|:)?\s+(.+)$/i) ?? text.match(/^(?:please )?do ?n[o']?t forget(?: that| kwamba)\s+(.+)$/i) ?? text.match(/^usisahau (?:kwamba|kuwa)\s+(.+)$/i);
  if (keep && !/^(to|me|us|ku[a-z]+)\b/i.test(keep[1]!)) return call('remember', { text: keep[1] });
  const know = t.match(/\bwhat do you (?:know|remember)(?: about (.+))?$/) ?? t.match(/^(?:unajua|unakumbuka) nini(?: kuhusu (.+))?$/) ?? t.match(/^what did i tell you about (.+)$/) ?? t.match(/^nilikuambia nini kuhusu (.+)$/);
  if (know) return call('recall', { query: know[1] });
  const drop = t.match(/^(?:forget|sahau)(?: about| that| kuhusu| kwamba)?\s*(.*)$/);
  if (drop) return call('forget', { query: drop[1] || 'that' });
  if (/^what (did|have) (you|we|i) (just )?(do|done|did|say|said|tell you|ask|asked)\b/.test(t) && !/\b(sell|sold|buy|bought|make|made)\b/.test(t) || /^(umefanya nini|nimekuambia nini|umenifanyia nini|tumefanya nini)\b/.test(t)) return call('what_was_done', { date: dayOffset(t, now) ? addDays(businessDay(now), dayOffset(t, now)!) : undefined });

  // ── The app itself ──
  if (/^(lock( the app| it)?|log ?(me )?out|sign ?(me )?out|funga app|nitoe|toka)$/.test(t)) return call('lock_app');
  const page = t.match(/^(?:open|go to|take me to|fungua|nipeleke|nenda|enda|show me|show|nionyeshe)\s+(?:the |my |me |our |kwenye |kwa |ukurasa wa )*(.+?)(\s+(?:page|screen|ukurasa))?$/);
  const at = page && PAGES.find(([re]) => re.test(page[1]!))?.[1];
  if (at && (page[2] || !/^(show|nionyeshe)/.test(t) || ['printables', 'kalenda', 'wafanyakazi', 'mipangilio'].includes(at))) return at === 'kalenda' && /^(show|nionyeshe)/.test(t) ? call('list_events') : call('open_page', { page: at });
  if (/\b(speak|talk|switch|change|use|answer|ongea|sema|tumia|badilisha|zungumza)\b/.test(t) && /\b(english|kiingereza|kizungu|swahili|kiswahili)\b/.test(t)) return call('set_look', { lang: /\b(swahili|kiswahili)\b/.test(t) ? 'sw' : 'en' });
  if (/\b(dark|light|night|giza|mwanga)\s*(mode|look|theme|colou?rs?)?$/.test(t) && /\b(mode|look|theme|make it|switch|turn|mwonekano|rangi|weka)\b/.test(t)) return call('set_look', { theme: /\b(dark|night|giza)\b/.test(t) ? 'dark' : 'light' });
  if (/^(be quiet|stop (talking|speaking|reading)|(do ?n[o']?t|no) (speak|talk|voice)|mute|nyamaza|usiongee|acha kuongea)\b/.test(t)) return call('set_look', { voice: false });
  if (/^(speak|talk|read)( (out loud|aloud|to me|up))$|^(unmute|ongea|soma kwa sauti)$/.test(t)) return call('set_look', { voice: true });
  if (/^(how('?s| is| are)( the)? (business|things|the (day|stall|shop)|today|we doing)( going| doing| today| so far)*|biashara (ikoje|inaendaje|vipi)( leo)?|hali ya (biashara|duka)( ikoje)?|tunaendeleaje( leo)?|(give me |nipe )?(a |the )?(brief|update|summary of (the )?day|muhtasari))$/.test(t)) return call('day_story');
  if (/^(what('?s| is) next|what (should|do|must) i (need to )?do( now| next| first| today)?|what needs (me|doing|my attention)( now)?|(is there )?anything (for me|to do|else)( now)?|nifanye nini( sasa| leo)?|nini kinafuata|kuna (kazi|nini)( gani)? sasa)$/.test(t)) return call('what_next');

  // ── The calendar ──
  if (/\b(alarm|kengele|ringtone)\b.*\b(sound|sauti|tone|mlio)\b|\b(sound|sauti|mlio)\b.*\b(alarm|kengele)\b|\b(market bell|kengele ya soko|mango marimba|marimba( ya embe)?|basket drum|ngoma( ya kikapu)?)\b/.test(t)) return call('set_alarm_sound', { sound: t.match(/market bell|kengele ya soko|mango marimba|marimba ya embe|marimba|basket drum|ngoma ya kikapu|ngoma/)?.[0] });
  if (/^(what('?s| is| do i have| have i got)|which|show|list|any|is there|do i have|nina|nionyeshe|kuna|nimepanga)\b.*\b(calendar|booked|planned|scheduled?|events?|appointments?|reminders? (do i have|today|tomorrow)|alarms?|kalenda|nimepanga|yaliyopangwa)\b|^(my |the )?(calendar|schedule|events|alarms|kalenda( yangu)?)$|^what (do i have|have i got|is on|is happening)( (on|for))?( today| tomorrow| this week| next week| \w+day)$|^(nina nini|nimepanga nini|ratiba( yangu)?)\b/.test(t)) {
    const off = dayOffset(t, now);
    return off !== null && !/\bweek|wiki\b/.test(t) ? call('list_events', { date: addDays(businessDay(now), off) }) : call('list_events', /\bmonth|mwezi\b/.test(t) ? { days: 30 } : {});
  }
  const known = o.events?.length ? findByName(o.events, t.replace(/^(cancel|delete|remove|take|move|reschedule|shift|postpone|futa|ghairi|ondoa|sogeza|hamisha|ahirisha)\b/, ''), (x) => [x])[0] : undefined;
  const shift = text.match(/^(?:move|reschedule|shift|postpone|push|change|sogeza|hamisha|ahirisha)\s+(?:the |my |our )?(.+?)\s+(?:to|until|till|hadi|mpaka|iwe)\s+(.+)$/i);
  if (shift && !/\b(price|bei|pin|language)\b/i.test(shift[1]!) && !/\btm-?\d/i.test(t)) {
    const b = whenOf(shift[2]!, now);
    if (b) return call('move_event', { event: /^(it|that|hiyo|hilo)$/i.test(shift[1]!) ? o.focus?.event : shift[1]!.replace(/\s+(alarm|reminder|kengele|ukumbusho)$/i, ''), ...(dated(shift[2]!) ? { date: b.starts_on } : {}), time: b.start_time ?? undefined, ...(b.repeat === 'none' ? {} : { repeat: b.repeat, repeat_every: b.repeat_every }) });
  }
  if (/^(cancel|delete|remove|take|turn off|stop|futa|ghairi|ondoa|zima)\b/.test(t) && (/\b(alarms?|reminders?|events?|bookings?|meetings?|calendar|kengele|ukumbusho|kalenda|tukio)\b/.test(t) && !/\bdebt|deni\b/.test(t) || (known && !productIn(t, vocab) && !/\border|oda|sale\b/.test(t)))) return call('cancel_event', { event: known ?? (t.replace(/^(cancel|delete|remove|take|turn off|stop|futa|ghairi|ondoa|zima)\s+/, '').replace(/\b(the|my|our|alarms?|reminders?|events?|bookings?|from|off|calendar|kengele|ukumbusho|kalenda|ya|wa|kwenye|for|to)\b/g, ' ').trim() || o.focus?.event) });
  if (/^(i('?ve| have)? |we('?ve| have)? )?(done|finished|completed|nimemaliza|imekamilika|tumemaliza)\b/.test(t) && o.events?.length) { const e = findByName(o.events, t.replace(/^(i('?ve| have)? |we('?ve| have)? )?(done|finished|completed|nimemaliza|imekamilika|tumemaliza)( with)?/, ''), (x) => [x])[0]; if (e) return call('finish_event', { event: e }); }
  const selling = /\b(sold|meuza|spoiled|zimeoza|bought|nimenunua|tumenunua|paid me|amelipa)\b/.test(t);
  const forWhom = text.match(/^(?:please )?(?:remind|mkumbushe|kumbusha|wakumbushe|tell|ask)\s+(.+?)\s+(?:to|kwamba|a(?=[a-z]+e\b))\s*(.+)$/i);
  if (forWhom && /^(?:please )?(remind|mkumbushe|kumbusha|wakumbushe)/i.test(text)) {
    if (person && nameIn(forWhom[1]!, o.staff) === person) return booking(forWhom[2]!, now, person);
    if (/^(everyone|everybody|all( the)? staff|the staff|the team|us all|wote|wafanyakazi( wote)?)$/i.test(forWhom[1]!)) return booking(forWhom[2]!, now, 'everyone');
  }
  if (!/\b(order|oda)\b.*\b(for|kwa|ya)\b/.test(t) || /\bremind me|nikumbushe\b/.test(t)) {
    if (/^(please |can you |tafadhali |hey )*((remind|wake|ring|alert) (me|us)\b|set (an? |the |my )?(alarm|reminder)|ni(kumbushe|amshe|pigie (kengele|alarm))|tukumbushe|weka (alarm|kengele|ukumbusho)|don'?t let me forget|do ?n[o']?t forget to|usisahau ku)/.test(t)) return booking(text.replace(/^(?:please )?(don'?t let me forget( to)?|do ?n[o']?t forget to|usisahau )/i, 'remind me to '), now);
    if (/^(please |can you )?(book|schedule|plan)\s+(?!.*\b(orders?|oda)\b)/.test(t) && !/^plan$/.test(t) && !/^book(s|ed)/.test(t) || /^panga\b/.test(t) || /\b(in|on|to|kwenye) (the |my |our )?(calendar|kalenda)\b/.test(t)) return booking(text, now);
    if ((/^(every|each|kila)\s+/.test(t) || /^(i|we) (need|have|must|ought) to\b/.test(t)) && !question && !selling && !/\b(visits?|ziara)\b/.test(t)) { const b = parseBooking(text.replace(/^(i|we) (need|have|must|ought) to\s+/i, ''), now); if (b && !b.vague) return booking(text.replace(/^(i|we) (need|have|must|ought) to\s+/i, ''), now); }
  }

  // ── The staff ──
  if (person || o.focus?.who === 'staff') {
    const who = person ?? (/\b(him|her|them|he|she|they|yeye|huyo|mruhusu|mzuie|mnyime|usimruhusu|mzime)\b/.test(t) ? o.focus?.staff : undefined);
    if (who) {
      const rest = flat(t).replace(flat(who).trim(), ' ');
      if (/\bpin\b/.test(t)) return call('set_pin', { staff: who, pin: pinIn(t.replace(/^.*\bpin\b/, '')) ?? pinIn(t) ?? undefined });
      if (/^(what (can|may|is)|can|may|is|does|je|show me what)\b.*|\b(anaweza|anaruhusiwa) (kufanya )?nini\b/.test(t) && question && !/\b(sold|sell|sales?)\b.*\b(today|yesterday|week|month)\b/.test(t) && !/^(can|will) you\b/.test(t)) return call('list_staff', { staff: who });
      if (/\b(how much|how many|ngapi)\b.*\b(sold|sell|sales|made|meuza)\b|\b(sold|sales|ameuza)\b.*\b(how much|ngapi)\b|\bsales\b/.test(t) && question) return call('staff_sales', { staff: who, period: period(t) });
      if (/\b(switch|turn) (him |her |them )?off|\b(disable|deactivate|suspend|fire|sack|dismiss|mzime|mfukuze|zima)\b|\b(off|out) the (app|system)\b|\b(has left|no longer works|stopped working|ameacha kazi|hafanyi kazi)\b/.test(t)) return call('set_staff', { staff: who, active: false });
      if (/\b(switch|turn) (him |her |them )?(back )?on\b|\b(enable|activate|reactivate|mwashe|washa)\b|\b(is|amerudi) (back|kazini)\b/.test(t)) return call('set_staff', { staff: who, active: true });
      const role = t.match(/\b(?:make|mfanye|change|move)\b.*\b(owner|partner|mmiliki|seller|muuzaji|cashier|rider|delivery|dereva)\b|\b(?:awe|sasa ni|is now) (?:an? )?(owner|mmiliki|seller|muuzaji|rider|dereva)\b/);
      const r = role?.[1] ?? role?.[2];
      if (r) return call('set_staff', { staff: who, role: /owner|partner|mmiliki/.test(r) ? 'owner' : /seller|cashier|muuzaji/.test(r) ? 'seller' : 'delivery' });
      const phone = text.match(PHONE)?.[0];
      if (phone && /\b(phone|number|simu|nambari|namba)\b/.test(t)) return call('set_staff', { staff: who, phone });
      const code = t.match(/\btm-?\s?(\d{3,6}[a-z]?)\b/);
      if (code && /\b(give|assign|send|takes?|deliver|mpe|apeleke|peleka)\b/.test(t)) return call('assign_order', { code: `TM-${code[1]!.toUpperCase()}`, staff: who });
      if (!question && (DENY.test(t) || ALLOW.test(t)) && !nums.length) { const actions = permissionsIn(rest); if (actions.length) return call('set_permission', { staff: who, actions, allow: !DENY.test(t) }); }
    }
  }
  const hire = text.match(/^(?:add|hire|register|ongeza|ajiri|sajili)\s+(.+?)\s+(?:as|kama)\s+(?:an?\s+|our\s+|my\s+)?(?:new\s+)?(seller|cashier|rider|delivery(?: person| guy| man)?|staff|worker|muuzaji|dereva|mfanyakazi)\b(.*)$/i)
    ?? (() => { const m = text.match(/^(?:add|hire|register|ongeza|ajiri|sajili)\s+(?:an?\s+)?(?:new\s+)?(seller|cashier|rider|delivery(?: person| guy| man)?|staff(?: member)?|worker|muuzaji|dereva|mfanyakazi)(?:\s+mpya)?\s*(?:called|named|anayeitwa|anaitwa|,|:)?\s+(.+)$/i); return m ? [m[0], m[2]!.replace(PHONE, ' ').replace(/[\s,]*\b(with|na)?\s*pin\b.*$/i, ''), m[1]!, m[2]!] : null; })();
  if (hire) return call('add_staff', { name: title(hire[1]!.replace(/[^\p{L}' -]/gu, ' ').trim()), role: /rider|delivery|dereva/i.test(hire[2]!) ? 'delivery' : 'seller', phone: hire[3]?.match(PHONE)?.[0], pin: /\bpin\b/i.test(hire[3] ?? '') ? pinIn(hire[3]!.replace(/^.*\bpin\b/i, '')) ?? undefined : undefined });
  if (/^(who works|who is working|(show |list )?(me )?(my |the |our )?(staff|team|workers|wafanyakazi)( list| wangu)?$|nani (wanafanya|anafanya) kazi)/.test(t)) return call('list_staff');
  if (/\b(who|which (seller|person|one)|nani)\b.*\b(sold|sells|sell|selling|ameuza|anauza|wameuza)\b.*\b(most|more|best|zaidi|sana)\b|\bbest seller\b.*\b(staff|person)\b|\bsales (by|per) (person|seller|staff)\b/.test(t)) return call('staff_sales', { period: period(t) });

  // ── M-Pesa ──
  if (/^(which|what|how many|show me( the)?|malipo gani)\b.*\b(payments?|malipo)\b.*\b(wait|waiting|left|need|open|unanswered|without|yanasubiri|yamebaki)\b/.test(t)) return call('describe_payment');
  const negated = /\b(not|has ?n[o']?t|have ?n[o']?t|hajalipa|hawajalipa)\b/.test(t);
  if (!negated && (/^(who (has |have )?paid( me| us)?( by m-?pesa)?( today| yesterday| this week| this month)?|nani (amelipa|wamelipa)( kwa m-?pesa)?( leo| jana| wiki hii)?)$/.test(t) || /^(show |list |what |which |how many )?(me )?(the |my |all )*(m-?pesa )?payments?$/.test(t) || /^(show |list |what |which |how many )?(me )?(the |my |all )*(m-?pesa )?(payments?|money|m-?pesa)( that)?( came in| received| have come in| today| yesterday| this week| this month|( from) .+)+$/.test(t) || /^malipo (ya |yote )*(m-?pesa|leo|jana|wiki|mwezi)/.test(t))) return call('list_payments', { period: period(t), from: customer });
  if (/\b(not ours|not mine|not (for )?the business|is ?n[o']?t (ours|mine)|set (it|that|this) aside|ignore (it|that|this|the) ?(payment|one)?|si yetu|si yangu|si ya biashara|weka kando)\b/.test(t) && (o.focus?.txn || /\b(payment|malipo)\b/.test(t))) return call('set_aside_payment', { code: o.focus?.txn, ...(o.focus?.txn ? {} : { from: customer, amount_kes: last }) });
  if (/^(what did (they|he|she|that person|the customer) buy|what was (it|that|the payment) for|alinunua nini|(malipo hayo|hiyo) ni ya nini)$/.test(t)) return call('describe_payment', { code: o.focus?.txn });
  const what = text.match(/\b(?:payment|paid|m-?pesa|malipo|money|from [\w' ]+?|\d[\d,]*|ya [\w' ]+?)\b.*?\b(?:was|were|is|ilikuwa|yalikuwa|zilikuwa|ni) (?:for|ya|za) (.+)$/i);
  if (what && !question && parseItems(what[1]!.toLowerCase(), vocab).some((i) => i.product)) return call('describe_payment', { items: parseItems(what[1]!.toLowerCase(), vocab).filter((i) => i.product).map(clean), from: customer ?? text.match(/\bfrom ([A-Z][\w']+(?: [A-Z][\w']+)?)/)?.[1], amount_kes: findNumbers(text.slice(0, text.length - what[1]!.length).toLowerCase()).map((n) => n.value).find((n) => n >= 10) });

  // ── Money ──
  if (/^how much (did|have|has) (we|i) (make|made|earn(ed)?|take|taken|got|get|sell|sold)\b/.test(t) && !productIn(t, vocab) && !/\b(spoil|owe|debt)/.test(t)) return period(t) === 'today' ? call('get_today') : call('get_summary', { period: period(t) });
  if (/\b(close|funga|tufunge|nimefunga)\b.*\b(with|na|kwa|there (is|are)|cash|kasha)\b/.test(t) && last !== undefined && !/\bsaa|\bat\b/.test(t)) return call('close_day', { counted_cash: last });
  if (last !== undefined && !question && (/\b(there (is|are)|i (have|counted)|we have|kuna|nina|tuna|nimehesabu)\b.*\b(in|kwenye)\s+(the )?(cash )?(box|drawer|kasha|kabati)\b/.test(t) || /^(the )?(cash )?(box|drawer) has\b|^kasha (lina|ni)\b/.test(t))) return call('close_day', { counted_cash: last });
  if (/\b(cost|costed|ziligharimu|iligharimu|yaligharimu|zimegharimu)\b/.test(t) && last !== undefined && !question && productIn(t, vocab)) return call('price_purchase', { product: productIn(t, vocab), cost_kes: last });
  if (/^(what|how much|nini|show|list)\b.*\b(spend|spent|expenses?|matumizi|nimetumia|umetumia|tumetumia)\b|^(nimetumia|tumetumia) (ngapi|nini)|^(my |the )?(expenses|matumizi)( ya)?( leo| jana| wiki( hii)?| mwezi( huu)?| today| yesterday| this week| this month)?$/.test(t) && last === undefined) return call('list_expenses', { period: period(t) });
  if (/^(what|how much)\b.*\b(did|have) (i|we) (buy|bought|purchased?)\b|^(ni|tu)(linunua|menunua) nini\b|^(my |the )?purchases?( today| yesterday| this week| this month)$|^ununuzi wa (leo|jana|wiki|mwezi)/.test(t)) return call('list_purchases', { period: period(t) });
  if (/^(delete|remove|futa|ondoa)\b.*\b(expense|matumizi)\b/.test(t)) return call('remove_expense', { amount_kes: last });
  if (/\b(mark ?down|lower|reduce|cut|punguza|shusha)\b.*\b(everything|them all|all( of)? (them|the|it|those)|all prices|zote|yote|vyote)\b|\bmark\s+(everything|it all|them all|all( of)? (them|it))\s+down\b|\b(mark ?down|lower|reduce|punguza)\b.*\b(must (sell|go)|ripe|old|yanaiva|kiuzwe)\b/.test(t) && !nums.length && !productIn(t, vocab)) return call('mark_down_all');

  if (/^(which|what) (fruit|one|thing)s? (makes?|brings?|earns?|sells?)\b.*\b(most|best|more)\b|\b(best[- ]selling|top) fruits?\b|^tunda gani (linauza|linaleta|huuza)\b/.test(t)) return call('get_margins', { period: period(t, 'week') });
  const spent = EXPENSES.find(([re, k]) => re.test(t) && ['transport', 'market_fee', 'stall_rent', 'wages', 'phone', 'ice', 'licence'].includes(k))?.[1] ?? (/\b(bags|mifuko)\b/.test(t) ? 'bags_cups' : undefined);
  if (spent && last !== undefined && last >= 20 && nums.length === 1 && !question && !productIn(t, vocab) && t.split(' ').length <= 7 && (/^(record|write|put|add|andika|weka|rekodi)\b/.test(t) || t.split(' ').length <= 4)) return call('record_expense', { category: spent, amount_kes: last });
  if (/\b(tell me a joke|joke|make me laugh|kichekesho|nichekeshe|utani)\b/.test(t)) return call('joke');

  // ── Suppliers ──
  const sup = text.match(/^(?:add|new|ongeza|sajili)\s+(?:an?\s+)?(?:new\s+)?(?:supplier|msambazaji)(?:\s+mpya)?\s*(?:called|named|,|:)?\s+(.+)$/i);
  if (sup) { const phone = sup[1]!.match(PHONE)?.[0]; const m = sup[1]!.replace(PHONE, ' ').match(/^(.+?)(?:\s+(?:from|at|in|kutoka|wa soko la)\s+(.+?))?[\s,]*$/i); return call('add_supplier', { name: title(m?.[1] ?? ''), phone, market: m?.[2] ? title(m[2]) : undefined }); }
  const seller = nameIn(text, o.suppliers);
  if (seller && /\b(send|order|tuma|agiza|mtumie|text|message|whatsapp)\b/.test(t) && /\b(list|orodha|order|agiza)\b/.test(t) && !last) return call('message_supplier', { supplier: seller, date: dayOffset(t, now) !== null ? addDays(businessDay(now), dayOffset(t, now)!) : undefined });

  // ── Customers, gifts, messages ──
  const joins = text.match(/^(?:add|save|register|ongeza|sajili|mhifadhi)\s+(.+?)\s+(?:as|to|kama|kwenye)\s+(?:an?\s+|my\s+|our\s+|the\s+)?(?:new\s+)?(?:customers?|wateja|mteja)(?:\s+mpya)?\b(.*)$/i);
  if (joins && !/^(an?|the)$/i.test(joins[1]!)) return call('add_customer', { name: title(joins[1]!.replace(PHONE, ' ').trim()), phone: text.match(PHONE)?.[0] });
  const tell = text.match(/^(?:please )?(?:tell|message|text|whatsapp|write to|send (?:a )?(?:message|text|whatsapp) to|mwambie|waambie|mwandikie|mtumie ujumbe|tuma ujumbe kwa)\s+(.+)$/i);
  if (tell && !/^(me|us|mimi)\b/i.test(tell[1]!)) {
    const m = tell[1]!.match(/^(.+?)(?:\s*[:,]\s*|\s+(?:that|saying|kwamba|kuwa)\s+)(.+)$/i);
    const all = tell[1]!.match(/^((?:all |every ?one|everybody|all of )?(?:my |our |the )*(?:favou?rites?(?: customers?)?|customers|everyone|everybody|wateja(?: wote| wangu)*|wapendwa))\s*(.*)$/i);
    if (all) return call('message_customer', { customer: /favou?rite|wapendwa/i.test(all[1]!) ? 'favourites' : 'everyone', message: all[2]!.replace(/^(that|kwamba|kuwa|[:,])\s*/i, '') || undefined });
    const to = nameIn(m?.[1] ?? tell[1]!, o.customers) ?? nameIn(m?.[1] ?? tell[1]!, o.suppliers);
    if (to) { const body = m && nameIn(m[1]!, [to]) ? m[2]! : tell[1]!.slice(tell[1]!.toLowerCase().lastIndexOf(to.toLowerCase().split(' ').pop()!) + to.split(' ').pop()!.length).trim(); return o.customers?.includes(to) ? call('message_customer', { customer: to, message: body || undefined }) : call('message_supplier', { supplier: to, message: body || undefined }); }
  }
  if (/^(send|open|show|read|tuma|nionyeshe|soma)\s+(me )?(the |my |all )*(messages?|drafts?|ujumbe)( now| wote)?$/.test(t)) return call('list_messages');
  if (/^(delete|throw away|drop|remove|futa|tupa)\s+(the |my |all )*(messages?|drafts?|ujumbe)/.test(t)) return call('drop_messages', { customer });
  const every = t.match(/\b(?:every|after|kila|baada ya)\s+(\w+)\s+(?:visits?|times|ziara|mara)\b(.*)$/) ?? t.match(/\b(?:kila|baada ya)\s+(?:ziara|mara)\s+(\w+)\b(.*)$/);
  if (every && /\b(gets?|earns?|give|free|gift|reward|wins?|zawadi|bure|apate|wapate|mpe)\b/.test(t)) return call('set_rewards', { every: findNumbers(every[1]!)[0]?.value, gift: every[2]!.replace(/^[\s,]*(?:(?:they|customers?|a customer|he|she|wateja|mteja)\s+)?(?:gets?|earns?|wins?|give(?: them| him| her)?|apate|wapate|wapewe|apewe|is|with)?\s*/, '').trim() || undefined });
  if (/^(stop|switch off|turn off|zima|acha)\s+(the |all )*(gifts?|rewards?|zawadi)$/.test(t)) return call('set_rewards', { on: false });
  if (/^(start|switch on|turn on|washa)\s+(the )?(gifts?|rewards?|zawadi)$/.test(t)) return call('set_rewards', { on: true });
  if (/\b(best|top|favou?rite|loyal|frequent|regular|vip)\s+(customers?|clients?|people)\b|\bwateja (wangu )?(bora|wazuri|wapendwa|wa kila siku|wanaokuja sana)\b|\bwho comes (here )?(the )?(most|often)\b|\bnani (anakuja|hununua) (sana|zaidi)\b|\bwho (has )?earned (a |the )?(gift|reward)\b|\bwho should i reward\b/.test(t) && !/\b(make|mark|add|set|weka)\b/.test(t)) return call('top_customers');
  const cu = customer ?? (o.focus?.who === 'customer' && /\b(him|her|them|his|their|he|she|yeye|yake|wake|mpe|mwambie|huyo)\b/.test(t) ? o.focus.customer : undefined);
  if (cu) {
    if (/\b(favou?rites?|vip|star|mpendwa|wapendwa|kipenzi)\b/.test(t) && !question) return call('edit_customer', { customer: cu, favourite: !/\b(not|no longer|remove|un|si|sio|ondoa)\b/.test(t) });
    if (/^(please )?(reward|mzawadie)\b/.test(t) || (/\b(give|offer|mpe|mpatie|treat)\b/.test(t) && /\b(gift|reward|free|treat|zawadi|bure|offer|discount)\b/.test(t))) { const g = t.match(/\b(?:an?|one|two|some)\s+(?:free\s+)?(?!gift|reward|treat|offer)[a-z][a-z ]*$/)?.[0] ?? (productIn(t, vocab) ? `a free ${productIn(t, vocab)!.toLowerCase()}` : undefined); return call('give_reward', { customer: cu, gift: g && productIn(t, vocab) ? g : g && /\bfree\b/.test(g) ? g : undefined }); }
    if (/\b(usual|kawaida (yake|ya)|same as always|ile ya kila siku)\b/.test(t) && !question) return call('sell_usual', { customer: cu, method: payMethod(t) });
    if (/\b(limit|kikomo)\b/.test(t) && last !== undefined) return call('edit_customer', { customer: cu, credit_limit_kes: last });
    const phone = text.match(PHONE)?.[0];
    if (phone && /\b(phone|number|simu|nambari|namba|is|ni)\b/.test(t) && !/^(add|new|ongeza|sajili)/.test(t)) return call('edit_customer', { customer: cu, phone });
    if (/\b(birthday|born|siku ya kuzaliwa|amezaliwa|alizaliwa)\b/.test(t) && !question) { const b = parseBooking(`x ${t.replace(/^.*?\b(birthday|born|siku ya kuzaliwa|amezaliwa|alizaliwa)\b\s*(is|ni)?\s*/, '')}`, now); if (b && !b.vague) return call('edit_customer', { customer: cu, birthday: b.starts_on.slice(5) }); }
    if (/^(tell me (more )?about|who is|what about|how often|how many times|when did|when was|niambie kuhusu|habari za|ni nani|what does|anapenda nini|show me)\b/.test(t) && !/\bowe|debt|deni\b/.test(t)) return call('customer_story', { customer: cu });
    if (/\b(last (came|come|visit)|alikuja lini|huja mara ngapi|usually (buys?|takes?)|hununua nini|likes?)\b/.test(t) && question) return call('customer_story', { customer: cu });
  }

  // ── Settings ──
  const code = t.match(/\b(till|paybill|pochi|buy goods)\b[^\d]*((?:\d[\s-]?){5,12})$/);
  if (code && !question && !/\bsold|sale|mauzo\b/.test(t)) { const n = code[2]!.replace(/\D/g, ''); return call('set_business', code[1] === 'paybill' ? { paybill: n } : code[1] === 'pochi' ? { pochi: n } : { till: n }); }
  if (/\b(we |tuna|the (stall|shop) )?(open|opens|close|closes|fungua|funga|fungwa|funguliwa)s?\b.*\b(at|from|until|till|saa|hadi|mpaka|kuanzia)\b/.test(t) && !question && !/^(open|fungua|funga|close) (the |my )?(day|siku|page|app)/.test(t)) {
    const o1 = t.match(/\b(?:open(?:s|ing)?|(?:tuna|ina)?fung(?:ua|uliwa))\b\s*(?:at|from|kuanzia)?\s*(.+?)(?=\s+(?:and|na|to|until|till|hadi|mpaka)\s+(?:we )?(?:clos|tunafung|inafung|\d|saa)|$)/)?.[1];
    const o2 = t.match(/\b(?:clos(?:e|es|ing)|(?:tuna|ina)?fung(?:a|wa))\b\s*(?:at|by)?\s*(.+)$/)?.[1] ?? t.match(/\b(?:until|till|to|hadi|mpaka)\s+(.+)$/)?.[1];
    const open = o1 ? clock(o1, now) : undefined;
    const close = o2 ? clock(o2, now) : undefined;
    // "We close at 8": a stall that closes at eight closes at eight in the evening.
    const late = close && close < '12:00' && !/am|asubuhi|saa/.test(o2 ?? '') ? `${String(Number(close.slice(0, 2)) + 12).padStart(2, '0')}${close.slice(2)}` : close;
    if (open || late) return call('set_business', { open, close: late });
  }
  const pct = last !== undefined && last <= 90 && /\b(percent|per cent|%|asilimia)\b|%/.test(text.toLowerCase());
  if (pct && /\b(margin|profit|faida)\b/.test(t) && !question) return call('set_setting', { key: 'target_margin_pct', value: last });
  if (pct && /\b(mark ?down|punguzo|lower price)/.test(t) && !productIn(t, vocab)) return call('set_setting', { key: 'markdown_step_pct', value: last });
  if (pct && /\b(extra|buffer|more|zaidi)\b/.test(t) && /\b(buy|plan|list|nunua|orodha)/.test(t)) return call('set_setting', { key: 'plan_buffer_pct', value: last });
  if (last !== undefined && !question && /\b(cash|pesa)\b.*\b(differ|difference|tolerance|tofauti|short|off by)\b/.test(t) && /\b(allow|set|up to|weka|ruhusu|may)\b/.test(t)) return call('set_setting', { key: 'cash_tolerance_kes', value: last });
  if (last !== undefined && /\b(warn|tell|onya|niambie)\b.*\b(owe|nadaiwa|supplier)\b/.test(t) && /\b(more than|over|zaidi ya)\b/.test(t) && !question) return call('set_setting', { key: 'supplier_limit_kes', value: last });
  const flip = t.match(/\b(switch|turn|washa|zima)\s*(on|off)?\b.*\b(receipts?|risiti|sounds?|milio|food (safety )?(prompts?|reminders?)|usafi)\b\s*(on|off)?/);
  if (flip) return call('set_setting', { key: /receipt|risiti/.test(t) ? 'auto_receipts' : /food|usafi/.test(t) ? 'food_prompts' : 'sound', value: !(/\boff\b/.test(t) || flip[1] === 'zima') });
  if (/\b(delivery|kupeleka|usafiri)\b.*\b(to|within|near|kwa|hadi)\b.*\b(is|costs?|ni)\b/.test(t) && last !== undefined && !question && !/\border|oda\b/.test(t)) { const z = t.match(/\b(?:to|within|near|kwa|hadi)\s+(.+?)\s+(?:is|costs?|ni)\b/)?.[1]; if (z) return call('set_zone_fee', { zone: /^\d/.test(z) ? `Up to ${z}` : title(z), fee_kes: last }); }
  const sells = text.match(/^(?:we |i )?(?:start(?:ed)? selling|now sell|have started selling|add (?:a )?(?:new )?fruit(?: called)?,?|(?:tume|nime)anza kuuza|ongeza tunda(?: jipya)?)\s+(.+)$/i);
  if (sells) { const m = sells[1]!.match(/^(.+?)(?:\s+(?:at|for|kwa)\s+(.+))?$/i)!; const n = m[2] ? findNumbers(m[2].toLowerCase()) : []; const heap = /\b(heaps?|fungu|mafungu)\b/i.test(sells[1]!); return call('add_fruit', { fruit: (productIn(m[1]!.toLowerCase(), vocab) ?? title(m[1]!.replace(/\b(in )?(heaps?|fungu)\b.*$/i, '').trim().replace(/ies$/i, 'y').replace(/(o|ch|sh|x)es$/i, '$1').replace(/([^s])s$/i, '$1'))), price_kes: n[0]?.value, unit: heap ? 'heap' : /\b(kilo|kg)\b/i.test(sells[1]!) ? 'weight' : undefined, size: heap ? findNumbers(sells[1]!.toLowerCase()).map((x) => x.value).find((x) => x !== n[0]?.value) : undefined }); }
  const heap = t.match(/^(?:sell|add|uza|ongeza)\b.*\b(?:heaps?|fungu|mafungu)\s+(?:of|ya|za|la)\s+(\w+)\b.*\b(?:for|at|kwa)\s+(.+)$/);
  if (heap && productIn(t, vocab) && findNumbers(heap[1]!)[0]) return call('add_price', { product: productIn(t, vocab), unit: 'heap', size: findNumbers(heap[1]!)[0]!.value, price_kes: findNumbers(heap[2]!)[0]?.value });
  if (/^(we )?(stop(ped)? selling|no longer sell|do ?n[o']?t sell .* any ?more|acha kuuza|hatuuzi tena|tumeacha kuuza)\b/.test(t) && productIn(t, vocab)) return call('stop_fruit', { product: productIn(t, vocab) });
  const priced = t.match(/^(?:the )?(.+?)\s+(?:is|are|cost|costs|sasa ni|sasa iwe|zitakuwa|itakuwa)\s+(?:now\s+)?(?:at )?([\w ]+?)(?:\s+(?:shillings?|bob|each|a heap|a kilo|moja|kwa kilo))*$/);
  if (priced && /\b(now|sasa)\b/.test(t) && !question && productIn(priced[1]!, vocab) && findNumbers(priced[2]!)[0] && last! >= 5) { const i = parseItems(priced[1]!, vocab)[0]; return call('set_price', { item: productIn(priced[1]!, vocab), unit: i?.unit ?? (/\bkilo\b/.test(t) ? 'weight' : /\bheap|fungu\b/.test(t) ? 'heap' : undefined), price_kes: last }); }

  // ── Licences ──
  const lic = LICENCE.find(([re]) => re.test(t))?.[1];
  if (lic && !question) {
    if (/\b(runs? out|expires?|is due|ends?|valid until|good until|inaisha|itaisha|mwisho wake)\b/.test(t)) { const b = parseBooking(`x ${t.replace(/^.*?\b(runs? out|expires?|is due|ends?|valid until|good until|inaisha|itaisha|mwisho wake)\b/, '')}`, now); if (b && !b.vague) return call('add_licence', { kind: lic, due: b.starts_on, staff: lic === 'food_certificate' ? person : undefined }); }
    if (/\b(renewed|stamped|is done|got|have renewed|imefanywa upya|imepigwa|nimepiga|imesasishwa|nimefanya upya)\b/.test(t) && !nums.length) return call('mark_compliance_done', { kind: lic });
  }
  return null;
}
/** A bare day, hour or repeat: "Friday", "6", "every month". */
export const whenOf = (s: string, now: Date) => [`x ${s}`, `x at ${s}`].map((x) => parseBooking(x, now)).find((b) => b && !b.vague && b.title === 'X');
/** Whether words name a day, not only an hour. */
const dated = (s: string): boolean => /\d{4}-\d|\d\/\d|\d(?:st|nd|rd|th)\b|\btarehe\b|\b(today|tomorrow|tonight|leo|kesho|week|wiki|month|mwezi|juma\w+|alhamisi|ijumaa|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*day|sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)\b|\b\d{1,2}\s+[a-z]{3,9}\b(?<!\bam|\bpm)|\bin\s+\w+\s+days?\b|\bbaada ya\b/i.test(s);
export const clean = ({ product, unit, qty, grams, money, each_kes }: ReturnType<typeof parseItems>[number]) => Object.fromEntries(Object.entries({ product, unit, qty, grams, money, each_kes }).filter(([, v]) => v !== undefined)) as { product: string };

