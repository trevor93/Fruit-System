// Kiswahili time (Appendix C): saa moja = 07:00; the period word fixes morning, afternoon, evening or night.
import { findNumbers } from './swnum';
import { at, businessDay, weekday } from './money';
import type { Lang } from './types';

export type DayPart = 'asubuhi' | 'mchana' | 'jioni' | 'usiku' | null;
const PERIOD_WORDS: Array<[RegExp, Exclude<DayPart, null>]> = [
  [/\b(alfajiri|asubuhi)\b/, 'asubuhi'],
  [/\bmchana\b/, 'mchana'],
  [/\b(alasiri|jioni)\b/, 'jioni'],
  [/\busiku\b/, 'usiku'],
];

/** Swahili clock hour (1–12) + period → 24-hour hour. */
export function swahiliHour(h: number, period: DayPart): number {
  const base = (h + 6) % 12;
  switch (period) {
    case 'asubuhi': return base;
    case 'mchana': return base === 0 ? 12 : base + 12;
    case 'jioni': return base + 12;
    case 'usiku': return base >= 6 ? base + 12 : base;
    default: return base;
  }
}

const WEEKDAYS: Record<string, number> = { jumapili: 0, jumatatu: 1, jumanne: 2, jumatano: 3, alhamisi: 4, ijumaa: 5, jumamosi: 6,
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

export function dayOffset(text: string, now: Date): number | null {
  const t = text.toLowerCase();
  if (/\bkesho\s*kutwa\b|day after tomorrow/.test(t)) return 2;
  if (/\bkesho\b|\btomorrow\b/.test(t)) return 1;
  if (/\bjana\b|\byesterday\b/.test(t)) return -1;
  if (/\bleo\b|\btoday\b/.test(t)) return 0;
  for (const [w, d] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b${w}\\b`).test(t)) return ((d - weekday(businessDay(now)) + 7) % 7) || 7;
  }
  return null;
}

export interface TimeHit { hour: number; minute: number; ambiguous?: [number, number] }
const toMin = (hm: string) => { const [h, m] = hm.split(':').map(Number) as [number, number]; return h * 60 + m; };

/**
 * The time of day in a sentence: "saa tatu asubuhi", "saa nane mchana", "saa 3 na nusu", "3pm", "14:00".
 * With no period word, the reading inside opening hours wins; if both fit, the hit is `ambiguous`.
 */
export function parseTimeOfDay(text: string, hours = { open: '05:30', close: '20:00' }): TimeHit | null {
  const t = text.toLowerCase();
  const clock = t.match(/\b(\d{1,2})[:.](\d{2})\b/);
  if (clock && !/\bsaa\b/.test(t.slice(0, clock.index))) return { hour: Number(clock[1]), minute: Number(clock[2]) };
  const ampm = t.match(/\b(\d{1,2})\s?(am|pm)\b/);
  if (ampm) return { hour: (Number(ampm[1]) % 12) + (ampm[2] === 'pm' ? 12 : 0), minute: 0 };
  const saa = t.match(/\bsaa\s+(.*)$/);
  if (!saa || !saa[1]) return null;
  const after = saa[1];
  const n = findNumbers(after)[0];
  if (!n || n.start !== 0 || n.value < 1 || n.value > 12) return null;
  let minute = 0;
  if (/^\S+(\s+na\s+\S+)?\s+na\s+nusu\b|\bna nusu\b/.test(after)) minute = 30;
  else if (/\bna robo\b/.test(after)) minute = 15;
  const kasorobo = /\bkasorobo\b/.test(after);
  const period = PERIOD_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
  const fix = (h: number) => (kasorobo ? { hour: (h + 23) % 24, minute: 45 } : { hour: h, minute });
  if (period) return fix(swahiliHour(n.value, period));
  const a = swahiliHour(n.value, null);
  const b = a + 12;
  const open = toMin(hours.open);
  const close = toMin(hours.close);
  const inside = (h: number) => h * 60 + minute >= open && h * 60 + minute <= close;
  if (inside(a) && inside(b)) return { ...fix(a), ambiguous: [a, b] };
  if (inside(b) && !inside(a)) return fix(b);
  return fix(a);
}

export type Window = 'asubuhi' | 'mchana' | 'jioni';
export const windowFor = (hour: number): Window => (hour < 12 ? 'asubuhi' : hour < 15 ? 'mchana' : 'jioni');
export const WINDOW_HOURS: Record<Window, number> = { asubuhi: 9, mchana: 13, jioni: 17 };
/** The hour an order's window means: a name, or an exact "HH:MM". */
export const windowTime = (w: string): string => (w in WINDOW_HOURS ? `${String(WINDOW_HOURS[w as Window]).padStart(2, '0')}:00` : /^\d{2}:\d{2}$/.test(w) ? w : '12:00');
const ENDS: Record<Window, string> = { asubuhi: '12:00', mchana: '16:00', jioni: '20:00' };
/** The last moment an order is on time: the end of a named window, or half an hour after an exact time. */
export function windowEnd(w: string): string {
  if (w in ENDS) return ENDS[w as Window];
  const t = Math.min(23 * 60 + 59, toMin(windowTime(w)) + 30);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
/** The windows of a day that have not ended yet. */
export const windowsLeft = (day: string, now: Date): Window[] => (Object.keys(ENDS) as Window[]).filter((w) => Date.parse(at(day, ENDS[w])) > now.getTime());
const WINDOW_NAMES: Record<Window, [string, string]> = { asubuhi: ['in the morning', 'asubuhi'], mchana: ['in the afternoon', 'mchana'], jioni: ['in the evening', 'jioni'] };
/** "in the morning", "at 10:00"; "asubuhi", "10:00" (never "saa": that is the Swahili clock). */
export const windowWords = (w: string, lang: Lang): string => (w in WINDOW_NAMES ? WINDOW_NAMES[w as Window][lang === 'sw' ? 1 : 0] : lang === 'sw' ? windowTime(w) : `at ${windowTime(w)}`);
