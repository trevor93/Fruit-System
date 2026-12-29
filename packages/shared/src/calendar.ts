// The calendar's rules, ported from the Naim CRM (src/utils/calendarRules.js), which took them from the War Room: pure, no
// clock is read, so the page, the alarm on the phone and the Fruit Agent all work from the same days. Dates are Nairobi
// "YYYY-MM-DD", times "HH:MM".
import { addDays, at as moment, businessDay, cap, dayWords, daysBetween, weekday, ymd, hhmm } from './money';
import { findNumbers } from './swnum';
import { parseTimeOfDay } from './swtime';
import type { CalendarEvent, EventKind, Lang, Repeat, SoundId } from './types';

/** An event without a time rings now, and so does every early reminder: before the morning rush, when there is time to act. */
export const DEFAULT_ALARM = '06:00';
export const SOUNDS: ReadonlyArray<{ id: SoundId; en: string; sw: string; about: [string, string] }> = [
  { id: 'soko_bell', en: 'Market Bell', sw: 'Kengele ya Soko', about: ['A bright hand bell, swung twice', 'Kengele ya mkono, inalia mara mbili'] },
  { id: 'mango_marimba', en: 'Mango Marimba', sw: 'Marimba ya Embe', about: ['Warm wooden notes that climb', 'Marimba tamu inayopanda'] },
  { id: 'basket_drum', en: 'Basket Drum', sw: 'Ngoma ya Kikapu', about: ['A deep drum that is hard to miss', 'Ngoma nzito isiyopitwa'] },
];
export const isSound = (s: unknown): s is SoundId => SOUNDS.some((x) => x.id === s);
const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const isDay = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && addDays(s, 0) === s;

/** The 42 days (six weeks, Monday first) of a month's board. `month`: "YYYY-MM". */
export function monthGrid(month: string): string[] {
  const first = `${month}-01`;
  const start = addDays(first, -((weekday(first) + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
export const shiftMonth = (month: string, n: number): string => { const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };

type When = Pick<CalendarEvent, 'starts_on' | 'repeat' | 'repeat_every' | 'repeat_until'>;
export function occursOn(e: When, day: string): boolean {
  if (day < e.starts_on || (e.repeat_until && day > e.repeat_until)) return false;
  const n = Math.max(1, e.repeat_every || 1);
  const gap = daysBetween(e.starts_on, day);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const [sy, sm, sd] = e.starts_on.split('-').map(Number) as [number, number, number];
  switch (e.repeat) {
    case 'daily': return true;
    case 'every': return gap % n === 0;
    case 'weekly': return gap % (7 * n) === 0;
    // The 31st falls on the last day of a short month.
    case 'monthly': return ((y - sy) * 12 + (m - sm)) % n === 0 && d === Math.min(sd, lastDay(y, m));
    case 'yearly': return m === sm && d === Math.min(sd, lastDay(y, m));
    default: return gap === 0;
  }
}
export interface Occurrence { event: CalendarEvent; on: string; done: boolean; at: string | null }
/** Every occurrence between two days (both included), in order. */
export function occurrences(events: readonly CalendarEvent[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = [];
  const span = Math.min(400, daysBetween(from, to));
  for (const event of events) {
    if (event.deleted_at) continue;
    for (let i = 0; i <= span; i++) { const on = addDays(from, i); if (occursOn(event, on)) out.push({ event, on, done: event.done_dates.includes(on), at: event.start_time }); }
  }
  return out.sort((a, b) => (a.on + (a.at ?? '99')).localeCompare(b.on + (b.at ?? '99')) || a.event.title.localeCompare(b.event.title));
}
/** The next one not done yet, from this moment on. */
export const nextUp = (events: readonly CalendarEvent[], today: string, time: string, days = 400): Occurrence | null =>
  occurrences(events, today, addDays(today, days)).find((o) => !o.done && (o.on > today || (o.at ?? '23:59') >= time)) ?? null;

/** When the alarm of one occurrence rings, and its early reminders. */
export function alarmMoment(o: Pick<Occurrence, 'event' | 'on'>): { day: string; time: string } | null {
  if (!o.event.alarm) return null;
  let m = mins(o.event.start_time ?? DEFAULT_ALARM) - (o.event.alarm_before || 0);
  let day = o.on;
  while (m < 0) { m += 1440; day = addDays(day, -1); }
  return { day, time: `${pad(Math.floor(m / 60))}:${pad(m % 60)}` };
}
/** A reminder as far ahead as the repeat itself is left out: it would ring on the day of the one before. */
export function earlyMoments(o: Pick<Occurrence, 'event' | 'on'>): Array<{ day: string; time: string; days: number }> {
  if (!o.event.alarm) return [];
  const e = o.event;
  const gap = e.repeat === 'daily' ? 1 : e.repeat === 'every' ? e.repeat_every : e.repeat === 'weekly' ? 7 * e.repeat_every : Infinity;
  return [...new Set(e.remind_days)].filter((n) => n >= 1 && n <= 60 && n < gap).sort((a, b) => b - a).map((days) => ({ day: addDays(o.on, -days), time: DEFAULT_ALARM, days }));
}

const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SW_DAYS = ['Jumapili', 'Jumatatu', 'Jumanne', 'Jumatano', 'Alhamisi', 'Ijumaa', 'Jumamosi'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SW_MONTHS = ['Januari', 'Februari', 'Machi', 'Aprili', 'Mei', 'Juni', 'Julai', 'Agosti', 'Septemba', 'Oktoba', 'Novemba', 'Desemba'];
export const monthName = (month: string, lang: Lang): string => `${(lang === 'sw' ? SW_MONTHS : EN_MONTHS)[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
const ord = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
/** "every Monday", "every 5 days", "every month on the 28th"; "kila Jumatatu". '' for once. */
export function repeatWords(e: When, lang: Lang): string {
  const n = Math.max(1, e.repeat_every || 1);
  const w = weekday(e.starts_on);
  const d = Number(e.starts_on.slice(8));
  const m = Number(e.starts_on.slice(5, 7)) - 1;
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  switch (e.repeat) {
    case 'daily': return L('every day', 'kila siku');
    case 'every': return n === 1 ? L('every day', 'kila siku') : L(`every ${n} days`, `kila siku ${n}`);
    case 'weekly': return n === 1 ? L(`every ${EN_DAYS[w]}`, `kila ${SW_DAYS[w]}`) : L(`every ${n} weeks on ${EN_DAYS[w]}`, `kila wiki ${n}, ${SW_DAYS[w]}`);
    case 'monthly': return n === 1 ? L(`every month on the ${ord(d)}`, `kila mwezi tarehe ${d}`) : L(`every ${n} months on the ${ord(d)}`, `kila miezi ${n} tarehe ${d}`);
    case 'yearly': return L(`every year on ${d} ${EN_MONTHS[m]}`, `kila mwaka tarehe ${d} ${SW_MONTHS[m]}`);
    default: return '';
  }
}
/** "tomorrow at 10:00, every Monday". */
export function whenWords(e: When & Pick<CalendarEvent, 'start_time'>, today: string, lang: Lang, on = e.starts_on): string {
  const r = repeatWords(e, lang);
  return `${dayWords(on, today, lang === 'sw')}${e.start_time ? (lang === 'sw' ? ` ${e.start_time}` : ` at ${e.start_time}`) : ''}${r ? `, ${r}` : ''}`;
}

/** What the Android app is handed: each a real alarm that rings with the app closed, or (alarm: false) a plain notification. */
export interface PhoneAlarm { at: number; title: string; body: string; tag: string; urgent: boolean; alarm: boolean; sound?: SoundId; got?: string; link: string }
/** The alarms of the coming days. Two in one minute would cut each other off: the second rings a minute later. */
export function phoneAlarms(events: readonly CalendarEvent[], now: Date, lang: Lang, sound: SoundId, days = 45): PhoneAlarm[] {
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  const today = ymd(now);
  const from = now.getTime();
  const to = from + days * 86_400_000;
  const out: PhoneAlarm[] = [];
  for (const o of occurrences(events, addDays(today, -1), addDays(today, days + 61))) {
    if (o.done) continue;
    const e = o.event;
    const link = `/?event=${e.id}&day=${o.on}`;
    const about = [repeatWords(e, lang), e.notes.split('\n')[0]].filter(Boolean).join(' · ');
    const tone = isSound(e.alarm_sound) ? e.alarm_sound : sound;
    const a = alarmMoment(o);
    const t = a ? Date.parse(moment(a.day, a.time)) : 0;
    if (t > from && t <= to) out.push({ at: t, title: `${e.start_time ?? a!.time} · ${e.title}`.slice(0, 120), body: (cap(about) || L('In your calendar', 'Kwenye kalenda yako')).slice(0, 160), tag: `cal-${e.id}-${o.on}`, urgent: true, alarm: true, sound: tone, got: e.kind === 'pay' ? L('Paid', 'Imelipwa') : L('Done', 'Tayari'), link: `${link}&done=1` });
    for (const x of earlyMoments(o)) {
      const when = Date.parse(moment(x.day, x.time));
      if (when > from && when <= to) out.push({ at: when, title: `${x.days === 1 ? L('Tomorrow', 'Kesho') : L(`In ${x.days} days`, `Siku ${x.days} zijazo`)} · ${e.title}`.slice(0, 120), body: cap(whenWords(e, x.day, lang, o.on)).slice(0, 160), tag: `cal-${e.id}-${o.on}-${x.days}`, urgent: false, alarm: false, link });
    }
  }
  const taken = new Set<number>();
  return out.sort((x, y) => x.at - y.at || Number(y.alarm) - Number(x.alarm)).map((x) => { let k = Math.floor(x.at / 60_000); while (taken.has(k)) k++; taken.add(k); return k * 60_000 >= x.at ? { ...x, at: k * 60_000 } : x; }).slice(0, 100);
}
/** The alarms that ring in this minute, for a page that is open where no phone app rings them. */
export function dueNow(events: readonly CalendarEvent[], now: Date): Occurrence[] {
  const day = ymd(now);
  const time = hhmm(now);
  return occurrences(events, addDays(day, -1), addDays(day, 1)).filter((o) => { const a = alarmMoment(o); return !o.done && a?.day === day && a.time === time; });
}

// ── "Book it" in plain words ───────────────────────────────────────────────────────────────────────────────────────
export interface Booking { title: string; kind: EventKind; starts_on: string; start_time: string | null; repeat: Repeat; repeat_every: number; alarm_before: number; /** No day or time was said. */ vague: boolean }
const DAY = '(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|jumapili|jumatatu|jumanne|jumatano|alhamisi|ijumaa|jumamosi)';
const MONTH = '(jan(?:uary|uari)?|feb(?:ruary|ruari)?|mar(?:ch)?|machi|apr(?:il|ili)?|may|mei|june?|juni|july?|julai|aug(?:ust)?|agosti|sep(?:t|tember|temba)?|oct(?:ober)?|okt(?:oba)?|nov(?:ember|emba)?|dec(?:ember)?|desemba)';
const dayIndex = (w: string) => { const k = SW_DAYS.findIndex((d) => d.toLowerCase() === w); return k >= 0 ? k : EN_DAYS.findIndex((d) => d.toLowerCase().startsWith(w.slice(0, 3))); };
const monthIndex = (w: string) => { const k = SW_MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.slice(0, 3))); return k >= 0 ? k : EN_MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.slice(0, 3))); };
const real = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m) ? `${y}-${pad(m)}-${pad(d)}` : null);
const KIND: Array<[RegExp, EventKind]> = [
  [/\b(pay|rent|lipa|kodi|mshahara|wages|licen[cs]e|leseni|permit|fees?|bill)\b/i, 'pay'], [/\b(buy|get|collect|order|nunu[ae]|ninunue|chukua|agiza|restock)\b/i, 'buy'], [/\b(deliver|delivery|peleka|oda)\b/i, 'order'],
  [/\b(clean|repair|fix|service|sharpen|stamp|wash|safisha|tengeneza|osha|noa|muhuri|mizani|scale)\b/i, 'service'], [/\b(meet|meeting|call|visit|kutana|mkutano|pigia|tembelea)\b/i, 'meet'],
];
export const eventKind = (title: string): EventKind => KIND.find(([re]) => re.test(title))?.[1] ?? 'other';
/**
 * "Remind me to buy ice every Monday at 5am", "nikumbushe kesho saa kumi na moja asubuhi ninunue barafu", "pay stall rent on
 * the 5th every month, remind me 2 days before". Null when nothing is left to call it by.
 */
export function parseBooking(input: string, now: Date): Booking | null {
  const today = businessDay(now);
  let s = ` ${input.replace(/\s+/g, ' ').replace(/[?!]+$/, '').trim()} `;
  let date: string | null = null;
  let time: string | null = null;
  let repeat: Repeat = 'none';
  let every = 1;
  let before = 0;
  const take = (re: RegExp, fn: (m: RegExpExecArray) => boolean | void) => { const m = re.exec(s); if (!m || fn(m) === false) return; s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`; };
  const number = (w: string) => findNumbers(w)[0]?.value ?? (/^an?$/.test(w) ? 1 : NaN);
  const ahead = (w: string, atLeast = 0) => { const n = (dayIndex(w) - weekday(today) + 7) % 7; return addDays(today, n < atLeast ? n + 7 : n); };
  take(/^\s*(?:please\s+|tafadhali\s+|can you\s+|hey\s+)*(?:(?:remind|wake|ring|alert)\s+(?:me|us)(?:\s+up)?|set\s+(?:an?\s+|the\s+|my\s+)?(?:alarm|reminder)|(?:book|schedule|plan)(?:\s+(?:me|in))?|ni(?:kumbushe|amshe|pigie)|tukumbushe|weka\s+(?:alarm|kengele|ukumbusho)|panga)\b(?:\s+(?:that|kwamba|ya|kwa ajili ya))?/i, () => undefined);
  take(/\s,?\s*(?:and\s+|na\s+)?(?:remind\s+me|alarm|ring|nikumbushe)?\s*(\w+)\s+(min(?:ute)?s?|hours?|days?)\s+(?:before|early|earlier)\b/i, (m) => { const n = number(m[1]!.toLowerCase()); if (!(n > 0)) return false; before = /^d/i.test(m[2]!) ? n * 1440 : /^h/i.test(m[2]!) ? n * 60 : n; });
  take(/\s(dakika|saa|siku)\s+(\w+(?:\s+na\s+\w+)?)\s+kabla\b/i, (m) => { const n = number(m[2]!); if (!(n > 0)) return false; before = n * ({ dakika: 1, saa: 60, siku: 1440 } as Record<string, number>)[m[1]!.toLowerCase()]!; });
  take(/\s(?:put|add|iweke|weka)?\s*(?:it\s+)?(?:in|on|to|kwenye)\s+(?:the |my |our )?(?:calendar|kalenda)(?:\s+yangu)?\b/i, () => undefined);

  take(/\s(?:every|each)\s+(?:other|second)\s+day\b/i, () => { repeat = 'every'; every = 2; });
  take(/\s(?:every|each|kila)\s+(?:(\w+)\s+(days?|weeks?|months?)|(siku|wiki|miezi|mwezi)\s+(\w+))\b/i, (m) => {
    const n = number((m[1] ?? m[4] ?? '').toLowerCase());
    if (!(n >= 1 && n <= 365)) return false;
    const u = (m[2] ?? m[3])!.toLowerCase();
    every = n;
    repeat = /^(d|siku)/.test(u) ? (n === 1 ? 'daily' : 'every') : /^w/.test(u) ? 'weekly' : 'monthly';
  });
  take(new RegExp(`\\s(?:every|each|kila)\\s+${DAY}\\b`, 'i'), (m) => { date = ahead(m[1]!.toLowerCase()); repeat = 'weekly'; });
  take(/\s(?:every\s?day|daily|each\s+day|kila\s+siku|every\s+morning|kila\s+asubuhi|every\s+evening|kila\s+jioni)\b/i, (m) => { repeat = 'daily'; if (/morning|asubuhi/i.test(m[0])) time = '06:00'; if (/evening|jioni/i.test(m[0])) time = '18:00'; });
  take(/\s(?:every\s+week|weekly|each\s+week|kila\s+wiki)\b/i, () => { repeat = 'weekly'; });
  take(/\s(?:every\s+month|monthly|each\s+month|kila\s+mwezi)\b/i, () => { repeat = 'monthly'; });
  take(/\s(?:every\s+year|yearly|annually|each\s+year|kila\s+mwaka)\b/i, () => { repeat = 'yearly'; });

  take(/\s(?:at\s+)?(noon|midday|midnight)\b/i, (m) => { time = /midnight/i.test(m[1]!) ? '00:00' : '12:00'; });
  // A clock time in figures or in words: "5am", "five thirty pm", "half past six", "quarter to five in the evening".
  const HOUR = '\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
  const at = (h: number, min: number, part = ''): boolean | void => { if (h > 23 || min > 59) return false; const pm = /p|after|even|night/i.test(part); time = `${pad(h <= 12 && part ? (h % 12) + (pm ? 12 : 0) : h)}:${pad(min)}`; };
  const PART = '(a\\.?m\\.?|p\\.?m\\.?|(?:in\\s+the\\s+)?(?:morning|afternoon|evening)|at\\s+night|tonight)(?=[\\s,.!?])';
  take(new RegExp(`\\s(?:at\\s+)?(half|quarter)\\s+(past|to)\\s+(${HOUR})(?:\\s*${PART})?`, 'i'), (m) => { const h = number(m[3]!.toLowerCase()); const q = /half/i.test(m[1]!) ? 30 : 15; return /to/i.test(m[2]!) ? at(h - 1 || 12, 60 - q, m[4] ?? '') : at(h, q, m[4] ?? ''); });
  if (!time) take(new RegExp(`\\s(?:at\\s+|by\\s+|@\\s*)?(${HOUR})(?:[:.](\\d{2})|\\s+(thirty|fifteen|forty[ -]five))?\\s*(?:o'?clock\\s*)?${PART}`, 'i'), (m) => { const h = number(m[1]!.toLowerCase()); return h < 1 || (h > 12 && !/^\d/.test(m[1]!)) ? false : at(h, Number(m[2] ?? { thirty: 30, fifteen: 15 }[m[3]?.toLowerCase() ?? ''] ?? (m[3] ? 45 : 0)), h > 12 ? '' : m[4]!); });
  // "saa kumi na moja asubuhi": the Swahili clock, up to the word that ends it.
  take(/\ssaa\s+(?:\w+\s+(?:kamili\s*)?(?:na\s+(?:nusu|robo|moja|mbili)\s*)*(?:kasorobo\s*)?)(?:(?:za|ya)\s+)?(?:alfajiri|asubuhi|mchana|alasiri|jioni|usiku)?(?=[\s,.!?])/i, (m) => { const t = parseTimeOfDay(m[0].trim()); if (!t) return false; time = `${pad(t.hour)}:${pad(t.minute)}`; });
  if (!time) take(/\s(?:at\s+|by\s+|@\s*)?([01]?\d|2[0-3]):([0-5]\d)(?=[\s,.!?])/i, (m) => { time = `${pad(Number(m[1]))}:${m[2]}`; });
  // "At 5" on a fruit stall is five in the morning only when nothing else fits: 5 to 11 stay, 1 to 4 are the afternoon.
  if (!time) take(/\s(?:at|@)\s*(five|six|seven|eight|nine|ten|eleven|twelve|one|two|three|four)\s+(thirty|fifteen)(?=[\s,.!?])/i, (m) => { const h = number(m[1]!.toLowerCase()); time = `${pad(h <= 4 ? h + 12 : h)}:${/thirty/i.test(m[2]!) ? 30 : 15}`; });
  if (!time) take(/\s(?:at|@)\s*(\d{1,2}|five|six|seven|eight|nine|ten|eleven|twelve|one|two|three|four)(?=[\s,.!?])(?!\s*(?:bob|ksh|shillings?|each|a kilo))/i, (m) => { const h = number(m[1]!.toLowerCase()); if (!(h >= 0 && h <= 23)) return false; time = `${pad(h >= 1 && h <= 4 ? h + 12 : h)}:00`; });
  if (!time) take(/\s(?:in\s+the\s+|this\s+|tomorrow\s+(?=morning|afternoon|evening))?(morning|afternoon|evening|tonight|asubuhi|mchana|jioni|usiku)\b/i, (m) => { const w = m[1]!.toLowerCase(); time = /morn|asub/.test(w) ? '06:00' : /after|mchana/.test(w) ? '14:00' : /night|usiku/.test(w) ? '20:00' : '18:00'; if (/tonight/.test(w)) date = today; if (/tomorrow/i.test(m[0])) date = addDays(today, 1); });

  if (time) take(/\s(?:in\s+the\s+|this\s+)?(morning|afternoon|evening|asubuhi|mchana|jioni|usiku)(?=[\s,.!?])/i, (m) => { const h = Number((time as string).slice(0, 2)); if (/after|even|mchana|jioni|usiku/i.test(m[1]!) && h < 12) time = `${pad(h + 12)}${(time as string).slice(2)}`; if (/morn|asub/i.test(m[1]!) && h >= 13 && h <= 16) time = `${pad(h - 12)}${(time as string).slice(2)}`; });
  if (!date) take(/\s(?:day\s+after\s+tomorrow|kesho\s*kutwa)\b/i, () => { date = addDays(today, 2); });
  if (!date) take(/\s(?:on\s+)?(today|leo)\b/i, () => { date = today; });
  if (!date) take(/\s(?:on\s+)?(tomorrow|kesho)\b/i, () => { date = addDays(today, 1); });
  if (!date) take(/\s(?:in|after|baada\s+ya)\s+(?:(\w+)\s+(days?|weeks?|hours?|min(?:ute)?s?)|(siku|wiki|dakika)\s+(\w+))\b/i, (m) => {
    const n = number((m[1] ?? m[4] ?? '').toLowerCase());
    if (!(n > 0)) return false;
    const u = (m[2] ?? m[3])!.toLowerCase();
    if (/^(h|min|dak)/.test(u)) { const t = new Date(now.getTime() + n * (/^h/.test(u) ? 3600_000 : 60_000) + 59_999); date = ymd(t); time = hhmm(t); } else date = addDays(today, /^w/.test(u) ? n * 7 : n);
  });
  if (!date) take(/\s(\d{4}-\d{2}-\d{2})\b/, (m) => { if (!isDay(m[1]!)) return false; date = m[1]!; });
  if (!date) take(/\s(?:on\s+|tarehe\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=[\s,.!?])/, (m) => { const y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4)); let r = real(y, Number(m[2]), Number(m[1])); if (r && !m[3] && r < today) r = real(y + 1, Number(m[2]), Number(m[1])); if (!r) return false; date = r; });
  const monthDay = (d: number, w: string, year?: string) => { const m = monthIndex(w.toLowerCase()) + 1; const y = Number(year ?? today.slice(0, 4)); const r = real(y, m, d); return r && !year && r < today ? real(y + 1, m, d) : r; };
  if (!date) take(new RegExp(`\\s(?:on\\s+|tarehe\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+|mwezi\\s+wa\\s+)?${MONTH}(?:\\s+(\\d{4}))?\\b`, 'i'), (m) => { const r = monthDay(Number(m[1]), m[2]!, m[3]); if (!r) return false; date = r; });
  if (!date) take(new RegExp(`\\s(?:on\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'i'), (m) => { const r = monthDay(Number(m[2]), m[1]!, m[3]); if (!r) return false; date = r; });
  if (!date) take(new RegExp(`\\s(?:(next|this|on|coming|siku\\s+ya)\\s+)?${DAY}(?:\\s+(ijayo|next))?\\b`, 'i'), (m) => { date = ahead(m[2]!.toLowerCase(), /next/i.test(m[1] ?? '') ? 1 : 0); });
  if (!date) take(/\s(?:on\s+)?(?:(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)|tarehe\s+(\d{1,2}))\b/i, (m) => { const d = Number(m[1] ?? m[2]); const [y, mo] = today.split('-').map(Number) as [number, number]; const r = (d >= Number(today.slice(8)) ? real(y, mo, d) : null) ?? (mo === 12 ? real(y + 1, 1, d) : real(y, mo + 1, d)); if (!r) return false; date = r; });
  if (!date) take(/\s(?:next\s+week|wiki\s+ijayo)\b/i, () => { date = addDays(today, 7); });
  if (!date) take(/\s(?:next\s+month|mwezi\s+ujao)\b/i, () => { const n = shiftMonth(today.slice(0, 7), 1); date = `${n}-${pad(Math.min(Number(today.slice(8)), lastDay(Number(n.slice(0, 4)), Number(n.slice(5)))))}`; });

  const vague = !date && !time && (repeat as Repeat) === 'none';
  // A time already gone today means tomorrow.
  const on: string = date ?? (time && moment(today, time) <= now.toISOString() ? addDays(today, 1) : today);
  const title = s.replace(/\s+/g, ' ').replace(/^[\s,.:;-]*(?:(?:to|that|about|for|kwamba|ku|kuhusu|na|and|at|on)\s+)+/i, ' ').replace(/(?:\s(?:on|at|by|for|and|to|the|na|ya|saa|from))+\s*$/i, ' ').replace(/[\s,.;:-]+$/g, '').trim();
  if (!title) return null;
  return { title: cap(title), kind: eventKind(title), starts_on: on, start_time: time, repeat, repeat_every: every, alarm_before: before, vague };
}
