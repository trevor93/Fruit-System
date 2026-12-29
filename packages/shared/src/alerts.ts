// What needs attention now, worst first: the strip on Today, the scheduled checks and the briefs all read this.
import { at, businessDay, cap, daysBetween, kes, num, plural, sum, units } from './money';
import { amountOf, listOf, named } from './catalogue';
import { dueList } from './compliance';
import { expectedNow, gapAlert } from './cash';
import { isOpen, pendingMpesa } from './engine';
import { supplierBalances } from './ledger';
import { velocity } from './plan';
import { report } from './reports';
import { daysLeft, freshness, markdownAdvice, onHand, openBatches, productOnHand, type MarkdownAdvice } from './stock';
import { windowEnd, windowTime } from './swtime';
import { biz, type Batch, type ComplianceKind, type FruitData, type ID, type Lang, type StockCount } from './types';

export interface SellToday { batch: Batch; units: number; days: number; advice: MarkdownAdvice | null; value_kes: number | null }
/** Oldest first, with the markdown to offer. */
export function sellToday(d: FruitData, today: string): SellToday[] {
  const step = biz(d).settings.markdown_step_pct;
  return openBatches(d).filter((b) => freshness(b, today) !== 'fresh').map((batch) => {
    const n = onHand(d, batch);
    return { batch, units: n, days: daysLeft(batch, today), advice: markdownAdvice(d, batch, today, velocity(d, batch.product_id, today).perDay, step), value_kes: batch.unit_cost_kes_milli ? Math.round((n * batch.unit_cost_kes_milli) / 1000) : null };
  }).sort((a, b) => a.days - b.days || (b.value_kes ?? 0) - (a.value_kes ?? 0));
}
/** Missing fruit worth more than the tolerance, and at least 3 pieces (7.5). */
export function countAlarm(d: FruitData, c: StockCount): { alarm: boolean; kes: number | null; units: number } {
  const start = biz(d).business_day_start;
  const day = businessDay(c.counted_at, start);
  const r = report(d, day, day);
  const batches = new Map(d.batches.map((b) => [b.id, b]));
  const mine = d.stock_moves.filter((m) => m.ref_type === 'count' && m.ref_id === c.id && m.reason === 'missing');
  const known = mine.every((m) => batches.get(m.batch_id ?? '')?.unit_cost_kes_milli);
  const value = known ? Math.round(sum(mine, (m) => (-m.qty * (batches.get(m.batch_id ?? '')?.unit_cost_kes_milli ?? 0)) / 1000)) : c.missing_kes;
  return { alarm: c.missing_units >= 3 && (value ?? 0) > (r.revenue * biz(d).settings.shrink_tolerance_pct) / 100, kes: value, units: c.missing_units };
}
/** What a count found missing, fruit by fruit: "3 mangoes and 4.18 kg of grapes"; '' when nothing is. */
export const missingIn = (d: FruitData, c: Pick<StockCount, 'lines'>, lang: Lang): string => listOf(c.lines.flatMap((l) => { const p = d.products.find((x) => x.id === l.product_id); return p && l.expected > l.counted ? [amountOf(p, l.expected - l.counted, lang)] : []; }), lang);

export const COMPLIANCE_NAMES: Record<ComplianceKind, [string, string]> = {
  scale_stamp: ['Scale stamp', 'Muhuri wa mizani'], food_certificate: ['Food certificate', 'Cheti cha afya'], business_permit: ['Business permit', 'Leseni ya biashara'], market_licence: ['Market licence', 'Leseni ya soko'],
  stall_rent: ['Stall rent', 'Kodi ya kibanda'], hygiene_check: ['Hygiene check', 'Ukaguzi wa usafi'], price_board: ['Price board check', 'Ukaguzi wa bei ubaoni'],
};
export interface Alert { key: string; severity: 'alarm' | 'warn' | 'info'; title: string; body: string; go: string; ref?: ID }
const RANK = { alarm: 0, warn: 1, info: 2 };
export function alerts(d: FruitData, now: Date, lang: Lang, owner = true): Alert[] {
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  const b = biz(d);
  const today = businessDay(now, b.business_day_start);
  const name = (id: ID) => { const p = d.products.find((x) => x.id === id); return p ? L(p.name_en, p.name_sw) : '?'; };
  const unit = (id: ID, n: number) => units(n, d.products.find((x) => x.id === id)?.stock_unit ?? 'piece');
  const many = (id: ID, n: number) => { const p = d.products.find((x) => x.id === id); return p ? named(p, n) : '?'; };
  const out: Alert[] = [];
  if (owner) {
    const count = d.stock_counts.filter((c) => c.lines.length && daysBetween(businessDay(c.counted_at, b.business_day_start), today) <= 1).sort((x, y) => y.counted_at.localeCompare(x.counted_at))[0];
    if (count) {
      const g = countAlarm(d, count);
      const gone = missingIn(d, count, lang);
      if (g.alarm && gone) out.push({ key: `count:${count.id}`, severity: 'alarm', title: L(`${gone} missing`, `${cap(gone)} hazipo`), body: L(`At the last count, about ${kes(g.kes ?? 0)}.`, `Kwenye hesabu ya mwisho, karibu ${kes(g.kes ?? 0)}.`), go: 'funga', ref: count.id });
    }
    const closes = d.cash_sessions.filter((c) => c.status === 'closed').sort((x, y) => x.created_at.localeCompare(y.created_at));
    const lastClose = closes[closes.length - 1];
    const gap = lastClose && daysBetween(lastClose.day, today) <= 1 ? gapAlert(closes, b.settings.cash_tolerance_kes) : null;
    if (gap && lastClose) out.push({ key: `cash:${lastClose.id}`, severity: gap.level === 'alarm' ? 'alarm' : 'warn', title: L(`Cash short by ${kes(-gap.amount)}`, `Pesa pungufu ${kes(-gap.amount)}`), body: gap.reason === 'pattern' ? L('Short three times in the last five closes.', 'Pungufu mara tatu kati ya tano za mwisho.') : L('More than your tolerance at the last close.', 'Zaidi ya kiwango chako siku ilipofungwa.'), go: 'funga' });
    for (const c of new Map(closes.filter((x) => daysBetween(x.day, today) <= 1).map((x) => [`${x.staff_id}:${x.day}`, x])).values()) {
      const late = expectedNow(d, c.day, c.staff_id, 0);
      const who = d.staff.find((s) => s.id === c.staff_id)?.name ?? '';
      if (late > 0) out.push({ key: `late:${c.id}`, severity: 'warn', title: L(`${who} took ${kes(late)} cash after closing`, `${who} alipokea ${kes(late)} taslimu baada ya kufunga`), body: L('Nobody has counted it. Close the day again.', 'Hakuna aliyezihesabu. Funga siku tena.'), go: 'funga' });
    }
    const old = d.mpesa_txns.filter((x) => (x.status === 'unmatched' || x.status === 'suspicious') && now.getTime() - Date.parse(x.created_at) > 3600_000);
    if (old.length) out.push({ key: `mpesa:${old.length}`, severity: old.some((x) => x.status === 'suspicious') ? 'alarm' : 'warn', title: L(`${plural(old.length, 'M-Pesa payment needs a word', 'M-Pesa payments need a word')}`, `Malipo ${num(old.length)} ya M-Pesa yanasubiri neno`), body: kes(sum(old, (x) => x.amount_kes)), go: 'mpesa' });
    for (const c of dueList(d.compliance_items, today).filter((x) => x.days_left <= 14)) {
      const n = COMPLIANCE_NAMES[c.item.kind];
      out.push({ key: `due:${c.item.id}`, severity: c.days_left < 0 ? 'alarm' : c.days_left <= 3 ? 'warn' : 'info', title: c.days_left < 0 ? L(`${n[0]} is ${plural(-c.days_left, 'day')} late`, `${n[1]} imepita siku ${num(-c.days_left)}`) : L(`${n[0]} due ${c.days_left ? `in ${plural(c.days_left, 'day')}` : 'today'}`, c.days_left ? `${n[1]} siku ${num(c.days_left)} ${c.days_left === 1 ? 'imebaki' : 'zimebaki'}` : `${n[1]} inaisha leo`), body: c.item.note ?? '', go: 'leseni', ref: c.item.id });
    }
    const unpriced = d.purchases.filter((p) => !p.priced && !p.deleted_at);
    if (unpriced.length) out.push({ key: `price:${unpriced.length}`, severity: 'warn', title: L(`Add the price of ${num(unpriced.length)} purchase${unpriced.length > 1 ? 's' : ''}`, `Weka bei ya manunuzi ${num(unpriced.length)}`), body: L('Profit needs what you paid.', 'Faida inahitaji bei uliyolipa.'), go: 'nunua' });
    const limit = b.settings.supplier_limit_kes;
    for (const [id, bal] of supplierBalances(d.supplier_ledger)) if (limit > 0 && bal > limit) out.push({ key: `supplier:${id}`, severity: 'warn', title: L(`You owe ${d.suppliers.find((s) => s.id === id)?.name ?? ''} ${kes(bal)}`, `Unadaiwa na ${d.suppliers.find((s) => s.id === id)?.name ?? ''} ${kes(bal)}`), body: '', go: 'wasambazaji', ref: id });
  }
  for (const s of sellToday(d, today).filter((x) => x.days <= 0 || x.advice).slice(0, 4)) {
    if (s.days < 0) {
      out.push({ key: `sell:${s.batch.id}`, severity: 'warn', title: L(`${cap(many(s.batch.product_id, 2).replace(/^of /, ''))} past their day`, `${name(s.batch.product_id)}: siku yake imepita`), body: L(`${unit(s.batch.product_id, s.units)} left. Sell cheap now, or throw away.`, `${unit(s.batch.product_id, s.units)} ${s.units === 1 ? 'imebaki' : 'zimebaki'}. Uza kwa bei ya chini sasa, au tupa.`), go: 'stoo', ref: s.batch.product_id });
      continue;
    }
    out.push({ key: `sell:${s.batch.id}`, severity: s.days <= 0 ? 'warn' : 'info', title: L(`Sell the ${many(s.batch.product_id, 2).replace(/^of /, '')} today`, `Uza ${name(s.batch.product_id).toLowerCase()} leo`), body: L(`${unit(s.batch.product_id, s.units)} left${s.advice ? '. Mark it down to sell it all.' : '.'}`, `${unit(s.batch.product_id, s.units)} ${s.units === 1 ? 'imebaki' : 'zimebaki'}${s.advice ? '. Punguza bei ziishe.' : '.'}`), go: 'stoo', ref: s.batch.product_id });
  }
  for (const o of d.orders.filter((x) => isOpen(x) && x.scheduled_for <= today)) {
    const mins = (Date.parse(at(o.scheduled_for, windowTime(o.window))) - now.getTime()) / 60_000;
    const late = Date.parse(at(o.scheduled_for, windowEnd(o.window))) < now.getTime();
    if (o.status === 'new' && mins <= 120) out.push({ key: `order:${o.id}`, severity: late ? 'alarm' : 'warn', title: L(`Order ${o.code} is not packed`, `Oda ${o.code} haijapakiwa`), body: L(late ? 'It is late.' : `Due by ${windowEnd(o.window)}.`, late ? 'Imechelewa.' : `Inahitajika kabla ya ${windowEnd(o.window)}.`), go: 'oda', ref: o.id });
  }
  for (const p of d.products.filter((x) => x.active && x.kind === 'fruit')) {
    const v = velocity(d, p.id, today);
    if (v.days >= 7 && v.perDay >= 5 && productOnHand(d, p.id) <= 0) out.push({ key: `out:${p.id}`, severity: 'info', title: L(`${p.name_en} is finished`, `${p.name_sw} imeisha`), body: L(`You usually sell ${unit(p.id, v.perDay)} a day.`, `Kwa kawaida unauza ${unit(p.id, v.perDay)} kwa siku.`), go: 'nunua', ref: p.id });
  }
  const wait = pendingMpesa(d, now.getTime()).filter((s) => daysBetween(businessDay(s.created_at, b.business_day_start), today) <= 1);
  if (owner && wait.length) out.push({ key: `pending:${wait.length}`, severity: 'warn', title: L(`${plural(wait.length, 'M-Pesa sale')} not confirmed`, `Mauzo ${num(wait.length)} ya M-Pesa hayajathibitishwa`), body: kes(sum(wait, (s) => s.mpesa_kes)), go: 'mpesa' });
  return out.sort((x, y) => RANK[x.severity] - RANK[y.severity]);
}
