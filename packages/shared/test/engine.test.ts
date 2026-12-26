import { describe, expect, it } from 'vitest';
import * as E from '../src/engine';
import { alerts, countAlarm, sellToday } from '../src/alerts';
import { dayMoney, soldBy } from '../src/cash';
import { balances, debtors, oldestUnpaid, supplierBalances } from '../src/ledger';
import { businessDay, kes, normalizePhone, round5, weight } from '../src/money';
import { buyingPlan, velocity } from '../src/plan';
import { report } from '../src/reports';
import { dates, freshness, landedCosts, onHand, productOnHand } from '../src/stock';
import { liveSales } from '../src/sales';
import { matchPayment } from '../src/mpesa';
import { runTool } from '../src/tools';
import { at, NOW, owner, rider, seller, stall } from './helpers';

const buy = (d: ReturnType<typeof stall>['d'], ids: ReturnType<typeof stall>['ids'], qty: number, cost: number, when = NOW, x = {}) =>
  E.recordPurchase(d, owner(when), { method: 'cash', lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', qty, cost_kes: cost }], ...x }).data;
const code = (f: () => unknown) => { try { f(); } catch (e) { return (e as E.WriteError).code; } return 'ok'; };

describe('money and days', () => {
  it('formats and rounds', () => { expect(kes(1250)).toBe('KSh 1,250'); expect(kes(-5)).toBe('−KSh 5'); expect(weight(1350)).toBe('1.35 kg'); expect(weight(250)).toBe('250 g'); expect(round5(22)).toBe(20); expect(round5(1)).toBe(5); });
  it('starts the business day at 04:30 in Nairobi, whatever the machine zone', () => {
    expect(businessDay(at('2026-11-24', '04:29'))).toBe('2026-11-23');
    expect(businessDay(at('2026-11-24', '04:30'))).toBe('2026-11-24');
  });
  it('normalises phones', () => { expect(normalizePhone('0712 345 678')).toBe('254712345678'); expect(normalizePhone('12345')).toBeNull(); });
});

describe('buying', () => {
  it('shares transport by value and the parts add up exactly', () => {
    expect(landedCosts([{ cost_kes: 1000 }, { cost_kes: 2000 }, { cost_kes: 500 }], 100)).toEqual([1029, 2057, 514]);
  });
  it('gives the batch its landed unit cost and dates', () => {
    const { d, ids } = stall();
    const n = E.recordPurchase(d, owner(), { method: 'cash', transport_kes: 200, lines: [{ product_id: ids.mango, packs: 2, pack: 'crate', qty: 160, cost_kes: 3000, ripeness: 'ripe' }] }).data;
    expect(n.batches[0]).toMatchObject({ qty_in: 160, unit_cost_kes_milli: 20000, ripe_from: '2026-11-25', sell_by: '2026-11-30', estimated: false });
  });
  it('estimates from the crate size, then a count corrects the units and the cost', () => {
    const { d, ids } = stall();
    let n = E.recordPurchase(d, owner(), { method: 'cash', lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', cost_kes: 1500 }] }).data;
    expect(n.batches[0]).toMatchObject({ qty_in: 80, estimated: true, unit_cost_kes_milli: 18750 });
    n = E.countReceived(n, owner(), n.batches[0]!.id, 75);
    expect(productOnHand(n, ids.mango)).toBe(75);
    expect(n.batches[0]).toMatchObject({ estimated: false, unit_cost_kes_milli: 20000 });
    expect(report(n, '2026-11-24', '2026-11-24').cost_lost).toBe(0);
  });
  it('lets a seller record a purchase without a price, and the owner price it later', () => {
    const { d, ids } = stall();
    let n = E.recordPurchase(d, seller(), { method: 'credit', supplier_id: ids.supplier, lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', qty: 100, cost_kes: 999 }] }).data;
    expect(n.purchase_lines[0]!.cost_kes).toBe(0);
    expect(n.batches[0]!.unit_cost_kes_milli).toBeNull();
    n = E.recordSale(n, seller(), { method: 'cash', items: [{ price_item_id: ids.piece, qty: 10 }] }).data;
    n = E.pricePurchase(n, owner(), n.purchases[0]!.id, { [n.purchase_lines[0]!.id]: 2000 }, { paid_kes: 500 });
    expect(n.batches[0]!.unit_cost_kes_milli).toBe(20000);
    expect(supplierBalances(n.supplier_ledger).get(ids.supplier)).toBe(1500);
    expect(report(n, '2026-11-24', '2026-11-24').cost_sold).toBe(200); // the sale made before the price is costed too
    expect(code(() => E.pricePurchase(n, seller(), n.purchases[0]!.id, {}))).toBe('not_allowed');
  });
});

describe('selling', () => {
  it('takes the oldest batch first and costs each part', () => {
    const { d, ids } = stall();
    let n = buy(d, ids, 5, 100, at('2026-11-23', '06:00'));
    n = buy(n, ids, 20, 600);
    n = E.recordSale(n, seller(), { method: 'cash', items: [{ price_item_id: ids.heap, qty: 2 }] }).data;
    expect(n.batches.map((b) => onHand(n, b))).toEqual([0, 17]);
    const r = report(n, '2026-11-24', '2026-11-24');
    expect([r.revenue, r.cost_sold, r.profit]).toEqual([200, 190, 10]);
  });
  it('sells by weight or by money', () => {
    const { d, ids } = stall();
    expect(E.priceLine(d, { price_item_id: ids.kilo, grams: 1350 })).toMatchObject({ units: 1350, line_kes: 810 });
    expect(E.priceLine(d, { price_item_id: ids.kilo, money: 100 })).toMatchObject({ units: 167, line_kes: 100 });
    expect(E.priceLine(d, { price_item_id: ids.appleKilo, grams: 600 })).toMatchObject({ units: 4, line_kes: 168 }); // stock is counted in apples
  });
  it('never stops the queue when the book is short, and stock never goes below zero', () => {
    const { d, ids } = stall();
    const n = E.recordSale(buy(d, ids, 3, 60), seller(), { method: 'cash', items: [{ price_item_id: ids.piece, qty: 5 }] }).data;
    expect(productOnHand(n, ids.mango)).toBe(0);
    const v = E.voidSale(n, seller(), n.sales[0]!.id, 'x');
    expect(productOnHand(v, ids.mango)).toBe(3);
  });
  it('needs a customer for credit, checks the limit, and splits must add up', () => {
    const { d, ids } = stall();
    const n = buy(d, ids, 100, 1000);
    const items = [{ price_item_id: ids.heap, qty: 11 }];
    expect(code(() => E.recordSale(n, seller(), { method: 'credit', items }))).toBe('need_customer');
    expect(code(() => E.recordSale(n, seller(), { method: 'credit', items, customer_id: ids.customer }))).toBe('over_limit');
    expect(code(() => E.recordSale(n, seller(), { method: 'split', items, split: { cash: 1, mpesa: 1, credit: 1 } }))).toBe('split');
  });
  it('voids with compensating rows: stock, debt and reports go back', () => {
    const { d, ids } = stall();
    let n = buy(d, ids, 40, 800);
    n = E.recordSale(n, seller(), { method: 'credit', customer_id: ids.customer, items: [{ price_item_id: ids.heap, qty: 2 }] }).data;
    n = E.voidSale(n, seller(), n.sales[0]!.id, 'wrong');
    expect(n.sales).toHaveLength(2);
    expect(liveSales(n.sales)).toHaveLength(0);
    expect(productOnHand(n, ids.mango)).toBe(40);
    expect(balances(n.credit_ledger).get(ids.customer)).toBe(0);
    expect(report(n, '2026-11-24', '2026-11-24')).toMatchObject({ revenue: 0, cost_sold: 0, cost_lost: 0 });
    expect(code(() => E.voidSale(n, owner(), n.sales[0]!.id, 'again'))).toBe('already');
  });
  it('lets a seller undo for two minutes only, and only their own sale', () => {
    const { d, ids } = stall();
    const n = E.recordSale(buy(d, ids, 10, 100), seller(), { method: 'cash', items: [{ price_item_id: ids.piece }] }).data;
    const id = n.sales[0]!.id;
    expect(code(() => E.voidSale(n, seller('2026-11-24T07:02:01.000Z'), id, ''))).toBe('too_late');
    expect(code(() => E.voidSale(n, { ...seller(), id: 'other' }, id, ''))).toBe('too_late');
    expect(code(() => E.voidSale(n, owner('2026-11-24T12:00:00.000Z'), id, 'x'))).toBe('ok');
  });
  it('confirms a waiting M-Pesa sale by amount within 15 minutes, in either order', () => {
    const { d, ids } = stall();
    const base = buy(d, ids, 40, 800);
    const sms = { code: 'TKA1B2C3D4', amount: 100, txTime: '2026-11-24T07:05:00.000Z', kind: 'till' as const };
    const sale = (x: typeof base) => E.recordSale(x, seller(), { method: 'mpesa', items: [{ price_item_id: ids.heap }] });
    const a = E.receiveMpesa(sale(base).data, owner('2026-11-24T07:05:30.000Z'), sms);
    expect(a.data.sales[0]).toMatchObject({ mpesa_status: 'confirmed', mpesa_txn_id: a.txn_id });
    const b = E.receiveMpesa(base, owner('2026-11-24T07:05:30.000Z'), sms);
    expect(b.match.type).toBe('none');
    expect(sale(b.data).sale.mpesa_status).toBe('confirmed');
    expect(code(() => E.receiveMpesa(a.data, owner(), sms))).toBe('duplicate_code');
    const late = E.receiveMpesa(sale(base).data, owner('2026-11-24T08:00:00.000Z'), { ...sms, txTime: '2026-11-24T07:16:00.000Z' });
    expect(late.match.type).toBe('none');
  });
});

describe('freshness and markdowns', () => {
  it('knows fresh, ripe and sell today', () => {
    expect(['2026-11-27', '2026-11-26', '2026-11-25', '2026-11-24'].map((sell_by) => freshness({ sell_by }, '2026-11-24'))).toEqual(['fresh', 'ripe', 'ripe', 'sell_today']);
  });
  it('moves the dates with the ripeness and grade', () => {
    const p = { ripen_days_min: 1, ripen_days_max: 4, life_days: 6 };
    expect(dates(p, '2026-11-24', 'unripe')).toEqual({ ripe_from: '2026-11-28', sell_by: '2026-12-01' });
    expect(dates(p, '2026-11-24', 'very_ripe', 'B')).toEqual({ ripe_from: '2026-11-24', sell_by: '2026-11-26' });
  });
  it('offers a markdown to cost at the lowest, and below cost only when the owner says so', () => {
    const { d, ids } = stall();
    const n = buy(d, ids, 50, 1150, at('2026-11-19', '06:00')); // 23 each; the heap sells at 25 each
    const s = sellToday(n, '2026-11-24')[0]!;
    expect(s).toMatchObject({ units: 50, days: 1 });
    expect(s.advice).toMatchObject({ unit_milli: 23000, at_cost: true, below_cost: false });
    const b = n.batches[0]!.id;
    expect(code(() => E.markDown(n, owner(), b, 10000))).toBe('below_cost');
    expect(code(() => E.markDown(n, seller(), b, 24000))).toBe('not_allowed');
    const m = E.markDown(n, owner(), b, 15000, true);
    const sold = E.recordSale(m, seller(), { method: 'cash', items: [{ price_item_id: ids.heap, batch_id: b }] });
    expect(sold.sale.amount_kes).toBe(60);
    expect(sold.data.stock_moves.map((x) => x.kind)).toEqual(['markdown_sale']);
    expect(E.recordSale(m, seller(), { method: 'cash', items: [{ price_item_id: ids.heap }] }).sale.amount_kes).toBe(100); // the normal tile keeps its price
  });
  it('values spoilage at the batch cost and takes it back whole', () => {
    const { d, ids } = stall();
    let n = buy(d, ids, 4, 80, at('2026-11-20', '06:00'));
    n = buy(n, ids, 40, 1200);
    const s = E.recordSpoilage(n, owner(), { product_id: ids.mango, qty: 6, reason: 'imeoza' });
    expect(s.lost_kes).toBe(4 * 20 + 2 * 30);
    expect(code(() => E.recordSpoilage(n, owner(), { product_id: ids.mango, qty: 45, reason: 'imeoza' }))).toBe('not_enough');
    const u = E.undoLast(s.data, owner());
    expect(productOnHand(u.data, ids.mango)).toBe(44);
    expect(report(u.data, '2026-11-24', '2026-11-24').spoiled_kes).toBe(0);
  });
});

describe('cups', () => {
  it('draws the recipe when made, sells from the cups, and makes the missing ones', () => {
    const { d, ids } = stall();
    let n = buy(d, ids, 40, 800);
    n = E.makeCups(n, seller(), ids.cup, 10).data;
    expect([productOnHand(n, ids.mango), productOnHand(n, ids.salad)]).toEqual([35, 10]);
    n = E.recordSale(n, seller(), { method: 'cash', items: [{ price_item_id: ids.cup, qty: 12 }] }).data;
    expect([productOnHand(n, ids.mango), productOnHand(n, ids.salad)]).toEqual([34, 0]);
    const r = report(n, '2026-11-24', '2026-11-24');
    expect([r.revenue, r.cost_sold, r.cost_lost]).toEqual([960, 120, 0]);
  });
});

describe('closing', () => {
  it('compares cash and stock, and raises the alarm for nine missing', () => {
    const { d, ids } = stall();
    let n = buy(d, ids, 100, 3000);
    n = E.recordSale(n, seller(), { method: 'cash', items: [{ price_item_id: ids.heap, qty: 5 }] }).data;
    n = E.recordExpense(n, { ...owner(), id: 'sel' }, { category: 'ice', amount_kes: 50 });
    const c = E.closeDay(n, seller(), { opening_float: 200, counted_cash: 630, counts: [{ product_id: ids.mango, counted: 71 }] });
    expect(c).toMatchObject({ variance: -20, missing_units: 9, missing_kes: 270 });
    expect(productOnHand(c.data, ids.mango)).toBe(71);
    expect(countAlarm(c.data, c.data.stock_counts[0]!)).toMatchObject({ alarm: true, kes: 270, units: 9 });
    expect(alerts(c.data, new Date(NOW), 'en')[0]).toMatchObject({ severity: 'alarm', title: '9 mangoes missing' });
  });
  it('checks what comes in after a close, without hiding the first result', () => {
    const { d, ids } = stall();
    const sale = (x: typeof d, time: string, method: 'cash' | 'mpesa' = 'cash') => E.recordSale(x, seller(at('2026-11-24', time)), { method, items: [{ price_item_id: ids.piece, qty: 5 }] }).data; // KSh 150
    let n = E.closeDay(sale(d, '18:00'), seller(at('2026-11-24', '19:00')), { opening_float: 200, counted_cash: 300, counts: [] });
    expect(n.variance).toBe(-50);
    const late = (x: typeof d) => alerts(x, new Date(at('2026-11-24', '19:40')), 'en').find((a) => a.key.startsWith('late:'));
    expect(late(n.data)).toBeUndefined();
    const more = sale(sale(n.data, '19:30'), '19:35', 'mpesa');
    expect(late(more)?.title).toMatch(/took KSh 150 cash after closing/);
    // The box went on from the 300 that was counted: 300 + 150.
    n = E.closeDay(more, seller(at('2026-11-24', '20:00')), { opening_float: 300, counted_cash: 450, counts: [] });
    expect(n.variance).toBe(0);
    expect(late(n.data)).toBeUndefined();
    expect(n.data.cash_sessions.map((c) => [c.expected_cash_kes, c.variance_kes, c.mpesa_kes])).toEqual([[350, -50, 0], [450, 0, 150]]);
    // A third close, after the owner took the evening's money away and left 100.
    n = E.closeDay(sale(n.data, '20:10'), seller(at('2026-11-24', '20:30')), { opening_float: 100, counted_cash: 240, counts: [] });
    expect(n.variance).toBe(-10);
    expect(report(n.data, '2026-11-24', '2026-11-24').variance[0]).toMatchObject({ closes: 3, total: -60 });
  });
  it('counts the cash a seller took from the box for a crate', () => {
    const { d, ids } = stall();
    const crate = { method: 'cash' as const, from_box: true, transport_kes: 100, lines: [{ product_id: ids.mango, packs: 1, pack: 'crate' as const, qty: 100 }] };
    expect(code(() => E.recordPurchase(d, seller(), crate))).toBe('need_paid');
    const n = E.recordPurchase(d, seller(), { ...crate, paid_kes: 2000 }).data;
    expect(dayMoney(n, '2026-11-24', 'sel').payouts).toBe(2100);
    expect(E.closeDay(n, seller(), { opening_float: 3000, counted_cash: 900, counts: [] }).variance).toBe(0);
    expect(n.purchase_lines[0]!.cost_kes).toBe(0); // the price is still the owner's to add
    const priced = E.pricePurchase(n, owner(), n.purchases[0]!.id, { [n.purchase_lines[0]!.id]: 1900 });
    expect(dayMoney(priced, '2026-11-24', 'sel').payouts).toBe(2100);
    expect(E.recordPurchase(d, owner(), { ...crate, method: 'mpesa', lines: [{ ...crate.lines[0]!, cost_kes: 2000 }] }).data.purchases[0]!.from_box).toBe(false);
  });
  it('says when more is counted than the book holds', () => {
    const { d, ids } = stall();
    const c = E.recordCount(buy(d, ids, 10, 100), seller(), [{ product_id: ids.mango, counted: 14 }]);
    expect(c.extra).toEqual([ids.mango]);
    expect(productOnHand(c.data, ids.mango)).toBe(14);
  });
});

describe('debts and orders', () => {
  it('settles the oldest first and refuses too much', () => {
    const { d, ids } = stall();
    let n = E.addDebt(d, owner(at('2026-10-01', '10:00')), ids.customer, 300);
    n = E.addDebt(n, owner(at('2026-11-20', '10:00')), ids.customer, 200);
    expect(debtors(n.customers, n.credit_ledger, '2026-11-24')[0]).toMatchObject({ balance: 500, bucket: '30+', tone: 2 });
    n = E.recordPayment(n, seller(), ids.customer, 300, 'cash');
    expect(oldestUnpaid(n.credit_ledger)).toBe(at('2026-11-20', '10:00'));
    expect(debtors(n.customers, n.credit_ledger, '2026-11-24')[0]).toMatchObject({ balance: 200, bucket: '0-7', tone: 0 });
    expect(code(() => E.recordPayment(n, seller(), ids.customer, 201, 'cash'))).toBe('over');
  });
  it('takes an order from new to paid, with the money in the rider\'s hands', () => {
    const { d, ids } = stall();
    let n = buy(d, ids, 100, 2000);
    const o = E.createOrder(n, seller(), { customer_id: ids.customer, items: [{ price_item_id: ids.heap, qty: 3 }], scheduled_for: '2026-11-24', window: '14:00', pickup: false, fee_kes: 50, placed_via: 'app', rider_id: 'rid' });
    n = o.data;
    expect(o.order).toMatchObject({ code: 'TM-1001', total_kes: 350 });
    expect(buyingPlan(n, '2026-11-24').lines).toEqual([]);
    n = E.setOrderStatus(n, seller(), o.order.id, 'packed');
    expect(productOnHand(n, ids.mango)).toBe(88);
    expect(code(() => E.setOrderStatus(n, { ...rider(), id: 'other' }, o.order.id, 'delivered'))).toBe('not_allowed');
    n = E.setOrderStatus(n, rider(), o.order.id, 'delivered');
    expect(balances(n.credit_ledger).get(ids.customer)).toBe(350);
    n = E.payOrder(n, rider(), o.order.id, 'cash');
    expect(balances(n.credit_ledger).get(ids.customer)).toBe(0);
    expect(dayMoney(n, '2026-11-24', 'rid').cashPayments).toBe(350);
    const r = report(n, '2026-11-24', '2026-11-24');
    expect(r).toMatchObject({ revenue: 350, cash: 350, credit: 0, by_kind: { order: 350 } });
    expect(code(() => E.payOrder(n, owner(), o.order.id, 'cash'))).toBe('already');
  });
  it('puts the fruit back when a packed order is cancelled', () => {
    const { d, ids } = stall();
    const o = E.createOrder(buy(d, ids, 20, 400), owner(), { customer_id: ids.customer, items: [{ price_item_id: ids.heap, qty: 2 }], scheduled_for: '2026-11-24', window: 'mchana', pickup: true, placed_via: 'phone' });
    let n = E.setOrderStatus(o.data, owner(), o.order.id, 'packed');
    n = E.setOrderStatus(n, owner(), o.order.id, 'cancelled');
    expect(productOnHand(n, ids.mango)).toBe(20);
    expect(report(n, '2026-11-24', '2026-11-24').revenue).toBe(0);
  });
  it('matches M-Pesa to an order by its code and to a debt by the phone', () => {
    const { d, ids } = stall();
    const o = E.createOrder(buy(d, ids, 20, 400), owner(), { customer_id: ids.customer, items: [{ price_item_id: ids.heap, qty: 2 }], scheduled_for: '2026-11-24', window: 'mchana', pickup: true, placed_via: 'phone' });
    const a = E.receiveMpesa(o.data, owner(), { code: 'TKA1B2C3D4', amount: 200, account: 'TM1001', txTime: NOW, kind: 'paybill' });
    expect(a.match).toMatchObject({ type: 'order', confidence: 0.99 });
    expect(a.data.orders[0]!.payment_status).toBe('paid');
    const b = E.receiveMpesa(E.addDebt(d, owner(), ids.customer, 500), owner(), { code: 'TKB1B2C3D4', amount: 200, payerPhone: '0712345678', txTime: NOW, kind: 'till' });
    expect(balances(b.data.credit_ledger).get(ids.customer)).toBe(300);
    const s = E.receiveMpesa(d, owner(), { code: 'TAAAAAAA11', amount: 200, txTime: NOW, kind: 'till' });
    expect(s.data.mpesa_txns[0]!.status).toBe('suspicious');
  });
});

describe('the buying plan', () => {
  it('weights the same weekday twice, treats a stock-out as "at least", and rounds up to whole crates', () => {
    const { d, ids } = stall();
    let n = d;
    // Four weeks of days: 40 mangoes on Tuesdays, 20 on other days; on one Monday they ran out at 5.
    for (let k = 28; k >= 1; k--) {
      const day = new Date(Date.parse('2026-11-24T00:00:00Z') - k * 86_400_000).toISOString().slice(0, 10);
      const tue = new Date(`${day}T00:00:00Z`).getUTCDay() === 2;
      const sold = k === 8 ? 5 : tue ? 40 : 20;
      n = buy(n, ids, sold + (k === 8 ? 0 : 1), 20 * sold, at(day, '06:00'));
      n = E.recordSale(n, seller(at(day, '12:00')), { method: 'cash', items: [{ price_item_id: ids.piece, qty: sold }] }).data;
      if (k !== 8) n = E.recordSpoilage(n, owner(at(day, '20:00')), { product_id: ids.mango, qty: productOnHand(n, ids.mango), reason: 'imeoza' }).data;
    }
    const v = velocity(n, ids.mango, '2026-11-24');
    expect(v.stockouts).toEqual(['2026-11-16']);
    expect(v.perDay).toBeGreaterThan(24);
    expect(v.perDay).toBeLessThan(27);
    const p = buyingPlan(n, '2026-11-24').lines[0]!;
    expect(p).toMatchObject({ usable: 0, pack: 'crate', packs: 2 }); // a crate was 21
    expect(p.units).toBeGreaterThanOrEqual(p.demand);
  });
});

describe('today against last week, at the same hour', () => {
  it('counts one business day up to a moment, without voided sales or other people', () => {
    const { d: d0, ids } = stall();
    const sale = (d: typeof d0, a: E.Actor) => E.recordSale(d, a, { items: [{ price_item_id: ids.piece, qty: 1 }], method: 'cash' });
    let d = sale(d0, owner(at('2026-11-17', '23:50'))).data;            // the evening before: Tuesday's business day
    d = sale(d, seller(at('2026-11-18', '03:00'))).data;                 // still Tuesday (the day starts 04:30)
    d = sale(d, seller(at('2026-11-18', '09:00'))).data;
    const gone = sale(d, seller(at('2026-11-18', '09:05')));
    d = E.voidSale(gone.data, seller(at('2026-11-18', '09:06')), gone.sale.id, 'undo');
    d = sale(d, owner(at('2026-11-18', '15:00'))).data;
    const by = (time: string, who: string | null = null) => soldBy(d, Date.parse(at('2026-11-18', time)), who);
    expect(by('04:00')).toBe(60);
    expect(by('08:59')).toBe(0);
    expect(by('09:30')).toBe(30);
    expect(by('15:00')).toBe(60);
    expect(by('15:00', 'sel')).toBe(30);
  });
});

describe('order codes from two phones without a network', () => {
  it('differ by the phone, and are found by number when that is enough', () => {
    const { d, ids } = stall();
    const make = (x: typeof d, letter: string) => E.createOrder(x, { ...owner(), letter }, { customer_id: ids.customer, items: [{ price_item_id: ids.piece, qty: 1 }], scheduled_for: '2026-11-24', window: '14:00', pickup: true, placed_via: 'app' });
    const a = make(d, 'A');
    const b = make(d, 'K');
    expect([a.order.code, b.order.code]).toEqual(['TM-1001A', 'TM-1001K']);
    const both = E.add(a.data, 'orders', b.order);
    expect(make(both, 'A').order.code).toBe('TM-1002A');
    expect(E.phoneLetter(both.orders, () => 0)).toBe('B');
    const say = (x: typeof d, code: string) => runTool(x, 'update_order', { code, status: 'packed' }, { actor: { ...owner(), kind: 'assistant' }, lang: 'en', now: new Date(NOW) });
    expect(say(a.data, 'TM-1001').data.orders[0]!.status).toBe('packed');
    expect(say(both, 'TM-1001').text).toMatch(/Which one: TM-1001A.*TM-1001K/);
    expect(say(both, 'TM-1001K').data.orders.map((o) => o.status)).toEqual(['new', 'packed']);
    const paid = (x: typeof d, account: string) => matchPayment({ amount: 30, payerName: '', payerPhone: '', txTime: NOW, account }, { orders: x.orders, customers: x.customers, balances: new Map(), sales: [] }).type;
    expect([paid(a.data, 'TM1001'), paid(both, 'TM1001K'), paid(both, 'TM1001')]).toEqual(['order', 'order', 'none']);
  });
});
