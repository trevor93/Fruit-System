// Three days of whatever can happen at the stall, in any order, from a fixed list of random numbers. Whatever is done,
// the figures people compare must agree, and an undo must bring every one of them back.
import { describe, expect, it } from 'vitest';
import * as E from '../src/engine';
import type { Actor } from '../src/engine';
import { dayMoney, expectedNow } from '../src/cash';
import { balances, supplierBalances } from '../src/ledger';
import { addDays, sum } from '../src/money';
import { report } from '../src/reports';
import { onHand, openBatches, productOnHand } from '../src/stock';
import { alerts } from '../src/alerts';
import { buyingPlan } from '../src/plan';
import type { FruitData } from '../src/types';
import { at, stall } from './helpers';

const FIRST = '2026-11-24';
const DAYS = [0, 1, 2].map((n) => addDays(FIRST, n));
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

const figures = (d: FruitData) => ({
  stock: d.products.map((p) => [p.name_en, productOnHand(d, p.id)]), owe: [...balances(d.credit_ledger)].filter((x) => x[1]).sort(), suppliers: [...supplierBalances(d.supplier_ledger)].filter((x) => x[1]).sort(),
  days: DAYS.map((x) => { const r = report(d, x, x); return [r.revenue, r.count, r.cash, r.mpesa, r.credit, r.cost_sold, r.cost_lost, r.expenses, r.profit]; }),
  box: DAYS.map((x) => ['own', 'sel'].map((who) => expectedNow(d, x, who, 0))), orders: d.orders.filter((o) => o.status !== 'cancelled').map((o) => [o.code, o.status, o.payment_status]),
});
function agree(d: FruitData, did: string) {
  for (const b of d.batches) { const n = onHand(d, b); expect(Number.isInteger(n) && n >= 0, `${did}: ${n} left in a batch`).toBe(true); }
  for (const x of DAYS) {
    const r = report(d, x, x);
    const m = dayMoney(d, x, null);
    expect(r.cash + r.mpesa + r.credit, `${did}: how it was paid`).toBe(r.revenue);
    expect([m.total, m.count], `${did}: Today and the report`).toEqual([r.revenue, r.count]);
    expect(sum(['own', 'sel'], (who) => dayMoney(d, x, who).total), `${did}: each person's part`).toBe(m.total);
    expect(r.revenue - r.cost_sold - r.cost_lost - r.expenses, `${did}: the profit`).toBe(r.profit);
  }
  const all = report(d, DAYS[0]!, DAYS[2]!);
  expect(all.revenue, `${did}: the days and the week`).toBe(sum(DAYS, (x) => report(d, x, x).revenue));
  for (const [t, rows] of Object.entries(d)) {
    const ids = (rows as Array<{ id: string }>).map((x) => x.id);
    expect(new Set(ids).size, `${did}: ids in ${t}`).toBe(ids.length);
    for (const row of (rows as object[]).slice(-6)) for (const [k, v] of Object.entries(row)) expect(v === undefined || Number.isNaN(v), `${did}: ${t}.${k}`).toBe(false);
  }
}

describe('any day at the stall', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('adds up, and undo brings it back (list %i)', (seed) => {
    const r = random(seed);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
    const n = (max: number) => 1 + Math.floor(r() * max);
    const { d: start, ids } = stall();
    let d = start;
    const done: Record<string, number> = {};
    for (const [k, day] of DAYS.entries()) {
      for (let i = 0; i < 45; i++) {
        const time = `${String(6 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`;
        const a: Actor = r() < 0.5 ? { id: 'own', role: 'owner', kind: 'staff', now: at(day, time) } : { id: 'sel', role: 'seller', kind: 'staff', now: at(day, time) };
        const method = pick(['cash', 'cash', 'mpesa'] as const);
        const fruit = pick([ids.mango, ids.grapes, ids.apple]);
        const acts: Record<string, () => FruitData> = {
          buy: () => E.recordPurchase(d, a, { method, supplier_id: r() < 0.5 ? ids.supplier : null, transport_kes: r() < 0.3 ? 200 : 0, paid_kes: undefined, lines: [{ product_id: fruit, packs: n(2), pack: 'crate', qty: fruit === ids.grapes ? n(9000) : n(90), ...(a.role === 'owner' ? { cost_kes: 100 * n(30) } : {}) }] } as never).data,
          sell: () => E.recordSale(d, a, { method, items: [{ price_item_id: pick([ids.piece, ids.heap]), qty: n(4) }, ...(r() < 0.4 ? [{ price_item_id: ids.kilo, money: 10 * n(60) }] : [])] }).data,
          split: () => { const total = 30 * 5; const cash = 10 * n(10); return E.recordSale(d, a, { method: 'split', split: { cash, mpesa: total - cash, credit: 0 }, items: [{ price_item_id: ids.piece, qty: 5 }] }).data; },
          credit: () => E.recordSale(d, a, { method: 'credit', customer_id: ids.customer, allowOverLimit: true, items: [{ price_item_id: ids.heap, qty: n(3) }] }).data,
          cup: () => E.recordSale(d, a, { method, items: [{ price_item_id: ids.cup, qty: n(3) }] }).data,
          spoil: () => E.recordSpoilage(d, a, { product_id: fruit, qty: n(5), reason: 'imeoza', kind: pick(['spoil', 'own_use', 'give'] as const) }).data,
          count: () => E.recordCount(d, a, [{ product_id: fruit, counted: Math.max(0, productOnHand(d, fruit) - 3 + n(4)) }]).data,
          paid: () => E.recordPayment(d, a, ids.customer, 10 * n(20), method),
          debt: () => E.addDebt(d, a, ids.customer, 10 * n(30), '', true),
          spend: () => E.recordExpense(d, a, { category: 'ice', amount_kes: 10 * n(20) }),
          supplier: () => E.paySupplier(d, a, ids.supplier, 100 * n(5), method, { from_box: r() < 0.5 }),
          lower: () => { const b = pick(openBatches(d, ids.mango)); return E.markDown(d, a, b.id, 1000 * (10 + n(15)), true); },
          order: () => E.createOrder(d, a, { customer_id: ids.customer, items: [{ price_item_id: ids.heap, qty: n(3) }], scheduled_for: day, window: '16:00', pickup: true, placed_via: 'phone' }).data,
          pack: () => { const o = pick(d.orders.filter((x) => x.status === 'new')); return E.setOrderStatus(d, a, o.id, 'packed'); },
          hand: () => { const o = pick(d.orders.filter((x) => x.status === 'packed')); return E.setOrderStatus(d, a, o.id, 'collected'); },
          payorder: () => { const o = pick(d.orders.filter((x) => x.status !== 'cancelled' && x.payment_status !== 'paid')); return E.payOrder(d, a, o.id, method); },
          drop: () => { const o = pick(d.orders.filter((x) => x.status === 'new' || x.status === 'packed')); return E.setOrderStatus(d, a, o.id, 'cancelled'); },
          voided: () => { const s = pick(d.sales.filter((x) => x.status === 'complete' && !x.void_of && !x.order_id)); return E.voidSale(d, a, s.id, 'wrong'); },
          close: () => E.closeDay(d, a, { opening_float: 500, counted_cash: 500 + 10 * n(200), counts: r() < 0.5 ? [{ product_id: fruit, counted: Math.max(0, productOnHand(d, fruit) - n(3) + 1) }] : [], cups: r() < 0.5 && productOnHand(d, ids.salad) ? [{ product_id: ids.salad, qty: productOnHand(d, ids.salad), as: 'spoil' as const }] : [] }).data,
          buylater: () => E.recordPurchase(d, a, { method: 'credit', supplier_id: ids.supplier, transport_kes: 100, fees_kes: 50, paid_kes: 100 * n(3), lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', cost_kes: 1500 }, { product_id: ids.grapes, packs: 1, pack: 'crate', qty: 5000, cost_kes: 1700 }] }).data,
          priced: () => { const p = pick(d.purchases.filter((x) => !x.priced && !x.deleted_at)); return E.pricePurchase(d, a, p.id, Object.fromEntries(d.purchase_lines.filter((l) => l.purchase_id === p.id).map((l) => [l.id, 100 * n(20)])), { transport_kes: 50 * n(4), method }); },
          recount: () => { const b = pick(openBatches(d, ids.mango).filter((x) => x.purchase_line_id)); return E.countReceived(d, a, b.id, 40 + n(60)); },
          cups: () => E.makeCups(d, a, ids.cup, n(6)).data,
          ride: () => E.createOrder(d, a, { customer_id: ids.customer, items: [{ price_item_id: ids.kilo, qty: 1, grams: 250 * n(6) }, { price_item_id: ids.cup, qty: n(3) }], scheduled_for: day, window: '16:00', pickup: false, fee_kes: 50 * n(4), landmark: 'Gate B', placed_via: 'phone' }).data,
          out: () => { const o = pick(d.orders.filter((x) => x.status === 'packed' && !x.pickup)); return E.setOrderStatus(d, a, o.id, r() < 0.5 ? 'on_the_way' : 'delivered'); },
          sms: () => { const open = d.sales.filter((x) => x.mpesa_status === 'pending'); const amount = r() < 0.7 && open.length ? pick(open).mpesa_kes : 10 * n(80); return E.receiveMpesa(d, a, { code: `T${seed}${k}${i}XYZQWE`.slice(0, 10), amount, payerPhone: r() < 0.5 ? '254712345678' : '254700111222', payerName: 'Jane', txTime: a.now!, kind: 'till' }).data; },
          match: () => { const t = pick(d.mpesa_txns.filter((x) => x.status === 'unmatched')); return E.applyMatch(d, a, t.id, E.suggest(d, t.id)); },
          refund: () => { const e = pick(d.expenses.filter((x) => !x.deleted_at)); return E.deleteExpense(d, a, e.id); },
        };
        const what = i === 0 && k === 0 ? 'buy' : pick(Object.keys(acts));
        const before = d;
        let after: FruitData;
        try { after = acts[what]!(); } catch (e) { if (e instanceof E.WriteError || e instanceof TypeError) continue; throw e; }
        done[what] = (done[what] ?? 0) + 1;
        agree(after, `${seed}/${day} ${time} ${a.id} ${what}`);
        if (!['close', 'voided', 'sms'].includes(what) && r() < 0.5) {
          const back = E.undoLast(after, { ...a, now: new Date(Date.parse(a.now!) + 30_000).toISOString() }).data;
          agree(back, `${seed}/${day} ${time} undo ${what}`);
          expect(figures(back), `${seed}/${day} ${time} ${a.id} undo ${what}`).toEqual(figures(before));
          d = back;
        } else d = after;
        alerts(d, new Date(at(day, time)), 'en');
      }
      buyingPlan(d, addDays(day, 1));
    }
    expect(Object.keys(done).length).toBeGreaterThan(9);
  });
});
