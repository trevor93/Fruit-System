import type { FruitData, ID, Order, Sale } from './types';

/** Sales that count: not a void row and not voided by one. */
export function liveSales(sales: Sale[]): Sale[] {
  const voided = new Set(sales.filter((s) => s.void_of).map((s) => s.void_of));
  return sales.filter((s) => s.status === 'complete' && !voided.has(s.id));
}
/** Cash, M-Pesa and credit of a sale. An order's sale starts as credit and becomes its payment's method once paid. */
export function split(s: Sale, orders: Map<string, Order>): { cash: number; mpesa: number; credit: number } {
  const o = s.order_id ? orders.get(s.order_id) : undefined;
  if (o?.payment_status === 'paid') return { cash: o.method === 'cash' ? s.amount_kes : 0, mpesa: o.method === 'mpesa' ? s.amount_kes : 0, credit: 0 };
  return { cash: s.cash_kes, mpesa: s.mpesa_kes, credit: s.credit_kes };
}
export const orderMap = (d: FruitData): Map<string, Order> => new Map(d.orders.map((o) => [o.id, o]));
/** The ledger rows an undo has taken back: a payment in here never came in. */
export const undoneRows = (rows: Array<{ note: string | null }>): Set<ID> => new Set(rows.flatMap((l) => (l.note?.startsWith('undo ') ? [l.note.slice(5)] : [])));
