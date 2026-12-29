// Who comes back, what they usually take, and when to thank them. A visit is a day on which someone bought, paid for an
// order or paid by M-Pesa under their own phone or name.
import { addDays, businessDay, daysBetween, phoneKey, sum } from './money';
import { liveSales } from './sales';
import { biz, type Customer, type FruitData, type ID, type Lang, type MpesaTxn, type SaleLine, type Settings } from './types';

export const rewardRule = (d: FruitData): NonNullable<Settings['rewards']> => biz(d).settings.rewards ?? { on: true, every: 10, gift: 'a free fruit cup' };
/** The gift by name: the one the app starts with is known in both languages, any other is as the owner wrote it. */
export const giftName = (gift: string, lang: Lang): string => (lang === 'sw' && gift === 'a free fruit cup' ? 'kikombe cha matunda bure' : gift);
/** What to call someone: "Peris", but "Mama Achieng". */
export const firstName = (n: string): string => (/^(mama|baba|mzee|shosh|bi|bwana|mr|mrs|miss|dr)\b/i.test(n) ? n.split(' ').slice(0, 2).join(' ') : n.split(' ')[0] ?? n);
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
/** The customer who made a payment: the same phone, or exactly the same name when only one customer has it. */
export function payerCustomer(d: Pick<FruitData, 'customers'>, t: Pick<MpesaTxn, 'phone' | 'payer_name'>): Customer | null {
  const k = t.phone.includes('*') ? '' : phoneKey(t.phone);
  const byPhone = k.length === 9 ? d.customers.find((c) => phoneKey(c.phone) === k) : undefined;
  if (byPhone) return byPhone;
  const n = nameKey(t.payer_name);
  const same = n ? d.customers.filter((c) => nameKey(c.name) === n) : [];
  return same.length === 1 ? same[0]! : null;
}
export type Level = 'new' | 'regular' | 'favourite' | 'star';
export interface CustomerFacts {
  customer: Customer; visits: number; visits_30: number; spent: number; spent_30: number; last_on: string | null; days_since: number | null; level: Level;
  /** What they buy most, the first the most often. */
  usual: Array<{ price_item_id: ID; label: string; qty: number; /** The usual weight, for what goes on the scale. */ grams: number | null; times: number }>;
  /** Visits since the last gift, and how many more until the next. */
  since_gift: number; to_go: number; ready: boolean;
  /** They used to come often and have stopped. */
  missing: boolean;
}
/** Every customer's facts, the most frequent first. One pass over the sales, so it stays quick with a year of them. */
export function customerFacts(d: FruitData, today: string): CustomerFacts[] {
  const start = biz(d).business_day_start;
  const rule = rewardRule(d);
  const from = addDays(today, -30);
  const txns = new Map(d.mpesa_txns.map((t) => [t.id, t]));
  const orders = new Map(d.orders.map((o) => [o.id, o.customer_id]));
  const lines = new Map<ID, SaleLine[]>();
  for (const l of d.sale_lines) { const have = lines.get(l.sale_id); if (have) have.push(l); else lines.set(l.sale_id, [l]); }
  const payer = new Map<string, ID | null>();
  const who = (t: MpesaTxn) => { const k = `${t.phone}|${t.payer_name}`; let id = payer.get(k); if (id === undefined) { id = payerCustomer(d, t)?.id ?? null; payer.set(k, id); } return id; };
  const seen = new Map<ID, { days: Set<string>; spent: number; spent_30: number; items: Map<ID, { label: string; qty: number; grams: number; times: number }> }>();
  const at = (id: ID) => { let x = seen.get(id); if (!x) { x = { days: new Set(), spent: 0, spent_30: 0, items: new Map() }; seen.set(id, x); } return x; };
  for (const s of liveSales(d.sales)) {
    const t = s.mpesa_txn_id ? txns.get(s.mpesa_txn_id) : undefined;
    const id = s.customer_id ?? (s.order_id ? orders.get(s.order_id) : undefined) ?? (t ? who(t) : null);
    if (!id) continue;
    const day = businessDay(s.created_at, start);
    const x = at(id);
    x.days.add(day); x.spent += s.amount_kes; if (day > from) x.spent_30 += s.amount_kes;
    for (const l of lines.get(s.id) ?? []) if (l.price_item_id) { const i = x.items.get(l.price_item_id) ?? { label: l.label, qty: 0, grams: 0, times: 0 }; i.qty += l.qty_items; i.grams += l.grams ?? 0; i.times++; x.items.set(l.price_item_id, i); }
  }
  const gifts = new Map<ID, string>();
  for (const r of d.rewards) if (!r.deleted_at) { const day = businessDay(r.created_at, start); if ((gifts.get(r.customer_id) ?? '') < day) gifts.set(r.customer_id, day); }
  return d.customers.map((customer): CustomerFacts => {
    const x = seen.get(customer.id);
    const days = [...(x?.days ?? [])].sort();
    const last = days[days.length - 1] ?? null;
    const visits_30 = days.filter((y) => y > from).length;
    const gift = gifts.get(customer.id);
    const since = gift ? days.filter((y) => y > gift).length : days.length;
    const days_since = last ? Math.max(0, daysBetween(last, today)) : null;
    const span = days.length > 1 ? daysBetween(days[0]!, last!) / (days.length - 1) : 0;
    return {
      customer, visits: days.length, visits_30, spent: x?.spent ?? 0, spent_30: x?.spent_30 ?? 0, last_on: last, days_since,
      level: customer.favourite || visits_30 >= 12 ? (visits_30 >= 16 ? 'star' : 'favourite') : visits_30 >= 4 ? 'regular' : 'new',
      usual: [...(x?.items ?? [])].map(([price_item_id, i]) => ({ price_item_id, label: i.label, qty: Math.max(1, Math.round(i.qty / i.times)), grams: i.grams ? Math.max(250, Math.round(i.grams / i.times / 250) * 250) : null, times: i.times })).sort((a, b) => b.times - a.times).slice(0, 3),
      since_gift: since, to_go: Math.max(0, rule.every - since), ready: rule.on && since >= rule.every,
      missing: days.length >= 6 && days_since !== null && days_since >= 7 && days_since > span * 2.5,
    };
  }).sort((a, b) => b.visits_30 - a.visits_30 || b.spent - a.spent || a.customer.name.localeCompare(b.customer.name));
}
/** People who keep paying by M-Pesa and are not in the customer list yet. */
export function newFaces(d: FruitData, today: string, least = 3): Array<{ name: string; phone: string; days: number; spent: number }> {
  const from = addDays(today, -30);
  const start = biz(d).business_day_start;
  const by = new Map<string, MpesaTxn[]>();
  for (const t of d.mpesa_txns) {
    if (t.status === 'suspicious' || t.status === 'ignored' || businessDay(t.tx_time, start) <= from || payerCustomer(d, t)) continue;
    const phone = t.phone.includes('*') ? '' : phoneKey(t.phone);
    const k = phone.length === 9 ? phone : nameKey(t.payer_name);
    if (k) by.set(k, [...(by.get(k) ?? []), t]);
  }
  return [...by.values()].map((ts) => ({ name: ts[ts.length - 1]!.payer_name, phone: ts[ts.length - 1]!.phone.includes('*') ? '' : ts[ts.length - 1]!.phone, days: new Set(ts.map((t) => businessDay(t.tx_time, start))).size, spent: sum(ts, (t) => t.amount_kes) }))
    .filter((x) => x.name && x.days >= least).sort((a, b) => b.days - a.days);
}
