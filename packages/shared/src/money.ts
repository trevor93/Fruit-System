// Shillings, pieces, grams and the business day. Every date is Nairobi time (UTC+3, no daylight saving), so the phone,
// the server functions (UTC) and the tests agree.
const EAT = 3 * 3_600_000;
export const pad2 = (n: number) => String(n).padStart(2, '0');

/** "KSh 1,250" (whole shillings; negative shows a minus). */
export function kes(n: number): string {
  const v = Math.round(n);
  return `${v < 0 ? '−' : ''}KSh ${Math.abs(v).toLocaleString('en-KE')}`;
}
export const num = (n: number): string => Math.round(n).toLocaleString('en-KE');
/** 1350 → "1.35 kg"; 250 → "250 g". */
export function weight(g: number): string {
  return Math.abs(g) >= 1000 ? `${(Math.round(g / 10) / 100).toLocaleString('en-KE')} kg` : `${Math.round(g)} g`;
}
/** Stock units for people: pieces as a number, grams as a weight. */
export const units = (n: number, unit: 'piece' | 'gram'): string => (unit === 'gram' ? weight(n) : num(n));
/** A price per stock unit × 1000, for people: "KSh 30 each", or "KSh 480 a kilo" (a thousandth per gram is a shilling per kilo). */
export const unitPrice = (milli: number, unit: 'piece' | 'gram', sw = false): string => (unit === 'gram' ? `${kes(milli)} ${sw ? 'kwa kilo' : 'a kilo'}` : `${kes(milli / 1000)} ${sw ? 'moja' : 'each'}`);

/** The first letter as a capital, where a sentence starts with a name. */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const uid = (): string => globalThis.crypto.randomUUID();

const shift = (at: string | Date | number) => new Date(new Date(at).getTime() + EAT);
export const ymd = (at: string | Date | number): string => shift(at).toISOString().slice(0, 10);
export const hhmm = (at: string | Date | number): string => shift(at).toISOString().slice(11, 16);
export const hourOf = (at: string | Date | number): number => shift(at).getUTCHours();
/** The moment of a Nairobi date and time: at('2026-12-22', '04:30'). */
export const at = (day: string, time = '12:00'): string => new Date(`${day}T${time.length === 5 ? time : `0${time}`}:00+03:00`).toISOString();

const minutes = (hm: string) => { const [h, m] = hm.split(':').map(Number) as [number, number]; return h * 60 + m; };
/** The business day a moment belongs to: the day starts at 04:30 by default. */
export function businessDay(when: string | Date | number, start = '04:30'): string {
  return ymd(new Date(when).getTime() - minutes(start) * 60_000);
}
/** The moment a business day began. */
export const startOf = (day: string, start = '04:30'): string => at(day, start);
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** 0 = Sunday. */
export const weekday = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();
export const sum = <T>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((a, x) => a + f(x), 0);
/** Round to the nearest 5 shillings (never 0): the coins a stall gives as change. */
export const round5 = (n: number): number => Math.max(5, Math.round(n / 5) * 5);

export const phoneKey = (p?: string | null) => (p ?? '').replace(/\D/g, '').slice(-9);
/** 0712…, +254712…, 712… → 254712…; null when it is not a Kenyan mobile number. */
export function normalizePhone(p: string): string | null {
  const k = phoneKey(p);
  return /^[71]\d{8}$/.test(k) ? `254${k}` : null;
}
export function waLink(phone: string, text: string): string {
  return `https://wa.me/${normalizePhone(phone) ?? phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}
