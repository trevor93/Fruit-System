// M-Pesa (sections 7.10 and 10.2): the confirmation SMS parser from the Duka System and the matcher, extended with
// orders. Pure functions, no network.
import { phoneKey } from './money';
import { liveSales } from './sales';
import type { Customer, MpesaTxn, Order, Sale } from './types';

export type MpesaKind = MpesaTxn['kind'];
export interface ParsedMpesa { code: string; amount: number; payerName?: string; payerPhone?: string; txTime: string; kind: MpesaKind; account?: string; balance?: number }
export type ParseResult = { ok: true; value: ParsedMpesa } | { ok: false; reason: 'empty' | 'no_code' | 'no_amount' | 'not_incoming' | 'no_date' };

const CODE = /\b([A-Z0-9]{10})\b\.?\s*Confirmed/i;
const AMOUNT = /(?:received|receive)\s+(?:Ksh|KES)\s?([\d,]+(?:\.\d{1,2})?)|(?:Ksh|KES)\s?([\d,]+(?:\.\d{1,2})?)\s+(?:has been\s+)?received/i;
const DATE = /on\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+at\s+(\d{1,2}):(\d{2})\s*(AM|PM)?/i;
const BAL = /balance\s+is\s+(?:Ksh|KES)\s?([\d,]+(?:\.\d{1,2})?)/i;
const PHONE = /(?:\+?254|0)(7\d{8}|1\d{8})/;
const MASKED = /(?:\+?254|0)\d{0,3}\s?\*{3,}\s?\d{3}/;

const toNum = (s: string) => Math.round(parseFloat(s.replace(/,/g, '')));
const title = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).trim();

export function parseMpesaSms(raw: string): ParseResult {
  const text = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, reason: 'empty' };
  const code = text.match(CODE)?.[1]?.toUpperCase();
  if (!code) return { ok: false, reason: 'no_code' };
  if (/\b(sent to|paid to|withdraw|You bought|airtime for)\b/i.test(text) && !/received/i.test(text)) return { ok: false, reason: 'not_incoming' };
  const am = text.match(AMOUNT);
  const amountStr = am?.[1] ?? am?.[2];
  if (!amountStr) return { ok: false, reason: 'no_amount' };
  const amount = toNum(amountStr);
  const d = text.match(DATE);
  if (!d) return { ok: false, reason: 'no_date' };
  const [, dd, mm, yy, hh, mi, ap] = d as unknown as [string, string, string, string, string, string, string | undefined];
  let year = Number(yy);
  if (year < 100) year += 2000;
  let hour = Number(hh) % 12;
  if ((ap ?? '').toUpperCase() === 'PM') hour += 12;
  if (!ap) hour = Number(hh);
  const p2 = (n: number | string) => String(n).padStart(2, '0');
  const txTime = new Date(`${year}-${p2(mm)}-${p2(dd)}T${p2(hour)}:${p2(mi)}:00+03:00`).toISOString();

  let payerPhone: string | undefined;
  const fromSeg = text.match(/from\s+(.+?)(?:\s+on\s+\d|\.\s|\.?$)/i)?.[1] ?? '';
  const ph = fromSeg.match(PHONE);
  if (ph?.[1]) payerPhone = '0' + ph[1];
  else if (MASKED.test(fromSeg)) payerPhone = (fromSeg.match(MASKED)?.[0] ?? '').replace(/\s/g, '');
  const payerName = title(fromSeg.replace(PHONE, '').replace(MASKED, '').replace(/[.,]/g, ' ').replace(/\s+/g, ' ')) || undefined;

  const kind: MpesaKind = /via Pochi|business balance/i.test(text)
    ? 'pochi'
    : /for account|account number|acc\.?\s/i.test(text)
      ? 'paybill'
      : /Ksh[\d,.]+\s+received from|Account balance|Buy Goods|till/i.test(text)
        ? 'till'
        : 'send_money';
  const account = text.match(/for account\s+([A-Z0-9 -]+?)\s+on/i)?.[1]?.trim();
  const balM = text.match(BAL);
  return { ok: true, value: { code, amount, payerName, payerPhone, txTime, kind, account, balance: balM?.[1] ? toNum(balM[1]) : undefined } };
}

const nameTokens = (s: string) => s.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !['baba', 'mama', 'mzee', 'shosh', 'the'].includes(w));

export type Match =
  | { type: 'order'; id: string; confidence: number; why: string }
  | { type: 'debt'; id: string; confidence: number; why: string }
  | { type: 'sale'; id: string; confidence: number; why: string }
  | { type: 'none' };

export interface MatchContext { sales: Sale[]; orders: Order[]; customers: Customer[]; balances: Map<string, number>; windowMin?: number }

/**
 * Section 7.10, in order: (1) STK checkout id is matched where the request was made; (2) Paybill account = order code
 * or customer phone; (3) payer phone → customer → oldest unpaid order → open debt; (4) amount within 15 minutes →
 * pending walk-in M-Pesa sale; (5) name + exact balance → debtor; otherwise none.
 */
export function matchPayment(p: Pick<ParsedMpesa, 'amount' | 'payerName' | 'payerPhone' | 'txTime' | 'account'>, ctx: MatchContext): Match {
  const unpaid = (d: Order) => (d.payment_status === 'unpaid' || d.payment_status === 'pay_on_delivery') && d.status !== 'cancelled';
  if (p.account) {
    const acc = p.account.toUpperCase().replace(/\s/g, '');
    // The code as given, or without the phone's letter when only one unpaid order has that number.
    const near = ctx.orders.filter((d) => unpaid(d) && [d.code, d.code.replace(/[A-Z]$/, '')].some((x) => x.replace('-', '') === acc.replace('-', '')));
    const del = near.find((d) => d.code.replace('-', '') === acc.replace('-', '')) ?? (near.length === 1 ? near[0] : undefined);
    if (del) return { type: 'order', id: del.id, confidence: 0.99, why: 'account=code' };
    const c = ctx.customers.find((x) => phoneKey(x.phone) === phoneKey(acc) && phoneKey(acc).length === 9);
    if (c) {
      const del2 = ctx.orders.filter((d) => d.customer_id === c.id && unpaid(d)).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))[0];
      if (del2) return { type: 'order', id: del2.id, confidence: 0.95, why: 'account=phone' };
      if ((ctx.balances.get(c.id) ?? 0) > 0) return { type: 'debt', id: c.id, confidence: 0.95, why: 'account=phone' };
    }
  }
  const pk = phoneKey(p.payerPhone);
  if (pk.length === 9 && !p.payerPhone?.includes('*')) {
    const c = ctx.customers.find((x) => phoneKey(x.phone) === pk);
    if (c) {
      const del = ctx.orders.filter((d) => d.customer_id === c.id && unpaid(d)).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))[0];
      if (del) return { type: 'order', id: del.id, confidence: 0.92, why: 'phone→order' };
      if ((ctx.balances.get(c.id) ?? 0) > 0) return { type: 'debt', id: c.id, confidence: 0.9, why: 'phone→debt' };
    }
  }
  const t = new Date(p.txTime).getTime();
  const w = (ctx.windowMin ?? 15) * 60_000;
  const sale = liveSales(ctx.sales)
    .filter((s) => s.mpesa_status === 'pending' && s.mpesa_kes === p.amount && Math.abs(new Date(s.created_at).getTime() - t) <= w)
    .sort((a, b) => Math.abs(new Date(a.created_at).getTime() - t) - Math.abs(new Date(b.created_at).getTime() - t))[0];
  if (sale) return { type: 'sale', id: sale.id, confidence: 0.85, why: 'amount+time' };
  if (p.payerName) {
    const pt = nameTokens(p.payerName);
    const c = ctx.customers.find((x) => (ctx.balances.get(x.id) ?? 0) === p.amount && nameTokens(x.name).some((n) => pt.includes(n)));
    if (c) return { type: 'debt', id: c.id, confidence: 0.7, why: 'name+balance' };
  }
  return { type: 'none' };
}

/** Duplicate code, a time in the future, an odd code or amount. */
export function suspiciousFlags(p: Pick<ParsedMpesa, 'code' | 'txTime' | 'amount'>, knownCodes: Set<string>, now = new Date()): string[] {
  const f: string[] = [];
  if (knownCodes.has(p.code)) f.push('duplicate_code');
  if (new Date(p.txTime).getTime() - now.getTime() > 10 * 60_000) f.push('future_time');
  if (!/^[A-Z]{2,3}[A-Z0-9]{7,8}$/.test(p.code) || /(\w)\1{5,}/.test(p.code)) f.push('odd_code');
  if (p.amount <= 0 || p.amount > 300_000) f.push('odd_amount');
  return f;
}

/** A believable M-Pesa code for the mock ("Simulate payment"). */
export function mockCode(rand: () => number = Math.random): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const N = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = 'T' + A[Math.floor(rand() * A.length)] + A[Math.floor(rand() * A.length)];
  for (let i = 0; i < 7; i++) s += N[Math.floor(rand() * N.length)];
  return s;
}
