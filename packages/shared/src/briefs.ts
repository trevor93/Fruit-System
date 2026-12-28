// Dawn, midday and evening briefs (section 9.5), written from the numbers; no model is needed.
import { addDays, businessDay, hourOf, kes, num, sum, units, weight } from './money';
import { countAlarm, missingIn, sellToday } from './alerts';
import { debtors, supplierBalances } from './ledger';
import { buyingPlan } from './plan';
import { report } from './reports';
import { isOpen } from './engine';
import { biz, type FruitData, type ID, type Lang, type Pack } from './types';

export type BriefKind = 'dawn' | 'midday' | 'evening';
export const PACK_NAMES = { crate: ['crate', 'kreti'], sack: ['sack', 'gunia'], box: ['box', 'boksi'], bunch: ['bunch', 'mkungu'], piece: ['piece', 'kipande'] } as const;
export function packs(n: number, pack: keyof typeof PACK_NAMES, lang: Lang): string {
  const [en, sw] = PACK_NAMES[pack];
  return lang === 'sw' ? `${sw} ${num(n)}` : `${num(n)} ${n === 1 ? en : pack === 'box' || pack === 'bunch' ? `${en}es` : `${en}s`}`;
}
/** What was bought, or should be: "2 crates", "8 pieces", "10 kg". */
export function bought(d: FruitData, l: { product_id: ID; packs: number; pack: Pack; qty_received?: number }, lang: Lang): string {
  if (l.pack !== 'piece') return packs(l.packs, l.pack, lang);
  const gram = d.products.find((p) => p.id === l.product_id)?.stock_unit === 'gram';
  return gram ? weight(l.qty_received ?? l.packs * 1000) : packs(l.qty_received ?? l.packs, 'piece', lang);
}
/** The cash the stall had at its last close (what is there to buy with). */
export const cashOnHand = (d: FruitData): number | null => d.cash_sessions.filter((c) => c.status === 'closed').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.counted_cash_kes ?? null;

export function brief(d: FruitData, kind: BriefKind, now: Date, lang: Lang): string[] {
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  const start = biz(d).business_day_start;
  const today = businessDay(now, start);
  const name = (id: ID) => { const p = d.products.find((x) => x.id === id); return p ? L(p.name_en, p.name_sw) : '?'; };
  const show = (id: ID, n: number) => units(n, d.products.find((x) => x.id === id)?.stock_unit ?? 'piece');
  const orders = (day: string) => d.orders.filter((o) => o.scheduled_for === day && isOpen(o));
  if (kind === 'dawn') {
    const plan = buyingPlan(d, today);
    const cash = cashOnHand(d);
    const owed = sum([...supplierBalances(d.supplier_ledger).values()].filter((x) => x > 0), (x) => x);
    const due = orders(today);
    return [
      plan.lines.length ? L('Good morning. To buy: ', 'Habari za asubuhi. Nunua: ') + plan.lines.slice(0, 6).map((l) => `${name(l.product_id)} ${bought(d, l, lang)}`).join(', ') + '.' : L('Good morning. The stock you have is enough for today.', 'Habari za asubuhi. Stoki uliyonayo inatosha leo.'),
      plan.budget_kes ? L(`About ${kes(plan.budget_kes)}${cash === null ? '' : `; ${kes(cash)} was in the box at closing`}.`, `Karibu ${kes(plan.budget_kes)}${cash === null ? '' : `; ${kes(cash)} zilikuwa kwenye kasha`}.`) : '',
      owed ? L(`You owe suppliers ${kes(owed)}.`, `Unadaiwa na wasambazaji ${kes(owed)}.`) : '',
      due.length ? L(`${num(due.length)} order${due.length > 1 ? 's' : ''} for today, ${kes(sum(due, (o) => o.total_kes))}.`, `Oda ${num(due.length)} za leo, ${kes(sum(due, (o) => o.total_kes))}.`) : '',
    ].filter(Boolean);
  }
  const r = report(d, today, today);
  if (kind === 'midday') {
    const list = sellToday(d, today);
    return [
      L(`So far today: ${kes(r.revenue)} from ${num(r.count)} sales.`, `Mpaka sasa: ${kes(r.revenue)}, mauzo ${num(r.count)}.`),
      list.length ? L('Sell first: ', 'Uza kwanza: ') + list.slice(0, 5).map((s) => `${name(s.batch.product_id)} ${show(s.batch.product_id, s.units)}`).join(', ') + '.' : L('Everything on the stall is fresh.', 'Matunda yote ni mabichi.'),
      list.some((s) => s.advice) ? L(`Mark down: ${list.filter((s) => s.advice).slice(0, 3).map((s) => name(s.batch.product_id)).join(', ')}.`, `Punguza bei: ${list.filter((s) => s.advice).slice(0, 3).map((s) => name(s.batch.product_id)).join(', ')}.`) : '',
    ].filter(Boolean);
  }
  const closes = d.cash_sessions.filter((c) => c.day === today && c.status === 'closed');
  const variance = sum(closes, (c) => c.variance_kes);
  const count = d.stock_counts.filter((c) => c.lines.length && businessDay(c.counted_at, start) === today).pop();
  const gap = count ? countAlarm(d, count) : null;
  const gone = count ? missingIn(d, count, lang) : '';
  const plan = buyingPlan(d, addDays(today, 1));
  const debt = sum(debtors(d.customers, d.credit_ledger, today), (x) => x.balance);
  return [
    L(`Today: ${kes(r.revenue)}. Cash ${kes(r.cash)}, M-Pesa ${kes(r.mpesa)}, credit ${kes(r.credit)}.`, `Leo: ${kes(r.revenue)}. Cash ${kes(r.cash)}, M-Pesa ${kes(r.mpesa)}, deni ${kes(r.credit)}.`),
    r.costs_known && r.revenue ? L(`Profit after costs: ${kes(r.profit)}.`, `Faida baada ya gharama: ${kes(r.profit)}.`) : '',
    closes.length ? (variance === 0 ? L('The cash is right.', 'Pesa iko sawa.') : L(`Cash is ${variance > 0 ? 'over' : 'short'} by ${kes(Math.abs(variance))}.`, `Pesa ${variance > 0 ? 'imezidi' : 'imepungua'} ${kes(Math.abs(variance))}.`)) : L('The day is not closed yet.', 'Siku bado haijafungwa.'),
    gone ? L(`Missing at the count: ${gone}${gap?.kes ? `, about ${kes(gap.kes)}` : ''}.`, `Hazipo kwenye hesabu: ${gone}${gap?.kes ? `, karibu ${kes(gap.kes)}` : ''}.`) : '',
    r.spoiled_kes ? L(`Spoiled: ${kes(r.spoiled_kes)}.`, `Zimeoza: ${kes(r.spoiled_kes)}.`) : L('Nothing spoiled.', 'Hakuna kilichooza.'),
    debt ? L(`Customers owe ${kes(debt)}.`, `Wateja wanadaiwa ${kes(debt)}.`) : '',
    plan.lines.length ? L('Tomorrow buy: ', 'Kesho nunua: ') + plan.lines.slice(0, 5).map((l) => `${name(l.product_id)} ${bought(d, l, lang)}`).join(', ') + '.' : '',
  ].filter(Boolean);
}
/** "Good morning" by the clock in Nairobi, with its sticker. */
export function greet(now: Date, lang: Lang): { text: string; sticker: 'good_morning' | 'good_night' | undefined } {
  const h = hourOf(now.toISOString());
  const en = h < 12 ? 'Good morning' : h < 16 ? 'Good afternoon' : 'Good evening';
  const sw = h < 12 ? 'Habari za asubuhi' : h < 16 ? 'Habari za mchana' : 'Habari za jioni';
  return { text: lang === 'sw' ? `${sw}. Tufanye nini?` : `${en}. What shall we do?`, sticker: h < 11 ? 'good_morning' : h >= 20 ? 'good_night' : undefined };
}
