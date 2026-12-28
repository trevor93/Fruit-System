// Cash check (section 7.5, F9): what should be in the box against what was counted, per person, per business day.
import { businessDay, sum } from './money';
import { liveSales, orderMap, split, undoneRows } from './sales';
import { biz, type CashSession, type FruitData } from './types';

export const DENOMINATIONS = [1000, 500, 200, 100, 50, 40, 20, 10, 5, 1] as const;
export const countDenominations = (counts: Partial<Record<number, number>>): number => sum(DENOMINATIONS, (v) => v * (counts[v] ?? 0));

/** The money of one business day for one person, or everyone when staffId is null. */
export function dayMoney(d: FruitData, day: string, staffId: string | null) {
  const start = biz(d).business_day_start;
  const on = (at: string) => businessDay(at, start) === day;
  const mine = (id: string | null) => staffId === null || id === staffId;
  const orders = orderMap(d);
  const sales = liveSales(d.sales).filter((s) => on(s.created_at) && mine(s.staff_id));
  const parts = sales.map((s) => split(s, orders));
  const gone = undoneRows(d.credit_ledger);
  const back = undoneRows(d.supplier_ledger);
  const pays = d.credit_ledger.filter((l) => l.type === 'payment' && !gone.has(l.id) && on(l.created_at) && mine(l.created_by));
  return {
    total: sum(sales, (s) => s.amount_kes),
    count: sales.length,
    cashSales: sum(sales, (s) => s.cash_kes),
    cash: sum(parts, (x) => x.cash), mpesa: sum(parts, (x) => x.mpesa), credit: sum(parts, (x) => x.credit),
    /** Cash taken for debts and orders. */
    cashPayments: sum(pays.filter((l) => l.method === 'cash'), (l) => l.amount_kes),
    mpesaPayments: sum(pays.filter((l) => l.method === 'mpesa'), (l) => l.amount_kes),
    payouts:
      sum(d.expenses.filter((e) => !e.deleted_at && e.paid_from === 'cash_box' && e.incurred_on === day && mine(e.staff_id)), (e) => e.amount_kes) +
      sum(d.purchases.filter((p) => !p.deleted_at && p.from_box && on(p.bought_at) && mine(p.staff_id)), (p) => p.paid_kes + p.transport_kes + p.fees_kes) +
      sum(d.supplier_ledger.filter((l) => l.type === 'payment' && l.from_box && l.method === 'cash' && !l.purchase_id && !back.has(l.id) && on(l.created_at) && mine(l.created_by)), (l) => l.amount_kes),
  };
}
/** What was sold on the business day of `until`, up to that moment. Today is compared with last week at the same hour. */
export function soldBy(d: FruitData, until: number, staffId: string | null): number {
  const start = biz(d).business_day_start;
  const day = businessDay(until, start);
  const near = d.sales.filter((s) => { const at = Date.parse(s.created_at); return at > until - 86_400_000 && at <= until; });
  const voided = new Set(d.sales.filter((s) => s.void_of).map((s) => s.void_of));
  return sum(near.filter((s) => s.status === 'complete' && !voided.has(s.id) && businessDay(s.created_at, start) === day && (staffId === null || s.staff_id === staffId)), (s) => s.amount_kes);
}
export const expectedCash = (openingFloat: number, m: ReturnType<typeof dayMoney>): number => openingFloat + m.cashSales + m.cashPayments - m.payouts;

/** What the box should hold now. After a first close, only what came in or went out since then is added to the change it
 *  was left with, so each close has its own result and none hides an earlier one. */
export function expectedNow(d: FruitData, day: string, staffId: string | null, openingFloat: number): number {
  const before = sum(d.cash_sessions.filter((c) => c.day === day && c.staff_id === staffId && c.status === 'closed'), (c) => c.expected_cash_kes - c.opening_float_kes);
  return expectedCash(openingFloat, dayMoney(d, day, staffId)) - before;
}

/** A shortage beyond tolerance, or three shortages in a person's last five closes. */
export function gapAlert(history: Pick<CashSession, 'staff_id' | 'variance_kes'>[], tolerance = 100) {
  const last = history[history.length - 1];
  if (!last) return null;
  if (last.variance_kes < -tolerance) return { level: 'alarm' as const, reason: 'single_gap' as const, amount: last.variance_kes };
  const shorts = history.filter((h) => h.staff_id === last.staff_id).slice(-5).filter((h) => h.variance_kes < 0);
  return shorts.length >= 3 ? { level: 'warn' as const, reason: 'pattern' as const, amount: sum(shorts, (h) => h.variance_kes) } : null;
}
