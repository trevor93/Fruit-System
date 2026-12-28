// Debts (section 7.8): the Duka credit ledger with the Hotel System's aging and reminder tone. The same functions serve
// customers (what they owe) and suppliers (what the owner owes).
import { daysBetween, kes, ymd } from './money';
import { undoneRows } from './sales';
import type { CreditRow, Customer, Lang, Supplier, SupplierRow } from './types';

type Any = CreditRow | SupplierRow;
/** A charge or purchase adds, a payment subtracts, an adjustment is signed. */
const signed = (r: Any) => (r.type === 'payment' ? -r.amount_kes : r.amount_kes);
export function recomputeChain<T extends Any>(rows: T[]): Array<T & { balance_after_kes: number }> {
  let bal = 0;
  return [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).map((r) => ({ ...r, balance_after_kes: (bal += signed(r)) }));
}
function balancesBy<T extends Any>(rows: T[], key: (r: T) => string): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(key(r), (out.get(key(r)) ?? 0) + signed(r));
  return out;
}
export const balances = (rows: CreditRow[]) => balancesBy(rows, (r) => r.customer_id);
export const supplierBalances = (rows: SupplierRow[]) => balancesBy(rows, (r) => r.supplier_id);

export function creditCheck(balance: number, add: number, limit: number) {
  const over = limit ? Math.max(0, balance + add - limit) : 0;
  return { ok: over === 0, over };
}
/** Overpayment guard: a payment above the balance is refused (the owner records the extra as an adjustment). */
export function paymentCheck(balance: number, amount: number) {
  if (!(amount > 0)) return { ok: false as const, reason: 'zero' as const };
  if (amount > balance) return { ok: false as const, reason: 'over' as const, over: amount - balance };
  return { ok: true as const };
}

/** Payments settle the oldest charges first; the date of the first charge still open. */
export function oldestUnpaid(rows: Any[]): string | null {
  const open: Array<{ at: string; left: number }> = [];
  let credit = 0;
  for (const r of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const v = signed(r);
    if (v > 0) open.push({ at: r.created_at, left: v });
    else credit -= v;
    while (credit > 0 && open[0]) {
      const take = Math.min(credit, open[0].left);
      open[0].left -= take;
      credit -= take;
      if (open[0].left === 0) open.shift();
    }
  }
  return open[0]?.at ?? null;
}

export type AgeBucket = '0-7' | '8-30' | '30+';
export interface Owing<P> { party: P; balance: number; oldest_days: number; bucket: AgeBucket; last_payment_days: number | null; tone: 0 | 1 | 2 }
export type Debtor = Owing<Customer>;
/** Reminder tone by days since the last payment: gentle under 14, firm 14 to 30, final after 30. */
export const escalationLevel = (days: number): 0 | 1 | 2 => (days > 30 ? 2 : days >= 14 ? 1 : 0);
export const bucketFor = (days: number): AgeBucket => (days <= 7 ? '0-7' : days <= 30 ? '8-30' : '30+');

function owing<P extends { id: string }>(parties: P[], rows: Any[], idOf: (r: Any) => string, today: string): Owing<P>[] {
  const mine = new Map<string, Any[]>();
  for (const r of rows) mine.set(idOf(r), [...(mine.get(idOf(r)) ?? []), r]);
  const gone = undoneRows(rows);
  const out: Owing<P>[] = [];
  for (const party of parties) {
    const list = mine.get(party.id) ?? [];
    const balance = list.reduce((a, r) => a + signed(r), 0);
    if (balance <= 0) continue;
    const oldest = oldestUnpaid(list);
    const oldest_days = oldest ? Math.max(0, daysBetween(ymd(oldest), today)) : 0;
    const lastPay = list.filter((r) => r.type === 'payment' && !gone.has(r.id)).map((r) => r.created_at).sort().pop();
    const last_payment_days = lastPay ? Math.max(0, daysBetween(ymd(lastPay), today)) : null;
    out.push({ party, balance, oldest_days, bucket: bucketFor(oldest_days), last_payment_days, tone: escalationLevel(last_payment_days ?? oldest_days) });
  }
  return out.sort((a, b) => b.balance - a.balance);
}
export const debtors = (customers: Customer[], rows: CreditRow[], today: string): Debtor[] => owing(customers, rows, (r) => (r as CreditRow).customer_id, today);
export const creditors = (suppliers: Supplier[], rows: SupplierRow[], today: string): Owing<Supplier>[] => owing(suppliers, rows, (r) => (r as SupplierRow).supplier_id, today);

export function payLine(b: { mpesa_mode: string; till_number: string; paybill: string; pochi_phone: string }, lang: Lang): string {
  const to = b.mpesa_mode === 'till' && b.till_number ? `Till ${b.till_number}` : b.mpesa_mode === 'paybill' && b.paybill ? `Paybill ${b.paybill}` : b.mpesa_mode === 'pochi' && b.pochi_phone ? `Pochi ${b.pochi_phone}` : '';
  return to ? (lang === 'sw' ? ` Lipa kwa ${to}.` : ` Pay to ${to}.`) : '';
}
export function reminderText(d: Pick<Debtor, 'party' | 'balance' | 'tone'>, b: Parameters<typeof payLine>[0] & { name: string }, lang: Lang = 'en'): string {
  const name = d.party.nickname || d.party.name;
  const amt = kes(d.balance);
  const pay = payLine(b, lang);
  if (lang === 'en') {
    if (d.tone === 0) return `Hello ${name}, a friendly reminder from ${b.name}: your fruit balance is ${amt}.${pay} Thank you!`;
    if (d.tone === 1) return `Hello ${name}, your balance at ${b.name} is ${amt} and has been open for a while. Please clear it this week.${pay}`;
    return `Hello ${name}, this is the final reminder from ${b.name}: ${amt} is still unpaid. Please pay by Friday so we can keep selling to you on credit.${pay}`;
  }
  if (d.tone === 0) return `Habari ${name}, ukumbusho mdogo kutoka ${b.name}: deni lako la matunda ni ${amt}.${pay} Asante!`;
  if (d.tone === 1) return `Habari ${name}, deni lako kwa ${b.name} ni ${amt} na limekaa muda. Tafadhali lilipe wiki hii.${pay}`;
  return `Habari ${name}, huu ni ukumbusho wa mwisho kutoka ${b.name}: ${amt} bado haijalipwa. Tafadhali lipa kabla ya Ijumaa ili tuendelee kukuuzia kwa deni.${pay}`;
}
