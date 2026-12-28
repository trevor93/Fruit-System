import { describe, expect, it } from 'vitest';
import * as E from '../src/engine';
import { report } from '../src/reports';
import { productOnHand } from '../src/stock';
import { alerts } from '../src/alerts';
import { addDays } from '../src/money';
import { at, owner, seller, stall } from './helpers';

const code = (f: () => unknown) => { try { f(); } catch (e) { return (e as E.WriteError).code; } return 'ok'; };

describe('a slip of the finger', () => {
  it('refuses a number no stall can mean, and saves the ones it can', () => {
    const { d, ids } = stall();
    expect(code(() => E.addDebt(d, owner(), ids.customer, 999_999_999_999, '', true))).toBe('too_big');
    expect(code(() => E.recordExpense(d, owner(), { category: 'ice', amount_kes: 10_000_000 }))).toBe('too_big');
    expect(code(() => E.recordExpense(d, owner(), { category: 'ice', amount_kes: 9_999_999 }))).toBe('ok');
    expect(code(() => E.recordExpense(d, owner(), { category: 'ice', amount_kes: 0 }))).toBe('bad_number');
  });
  it('refuses a phone number too short to call, for a customer, a supplier, a person and the business', () => {
    const { d, ids } = stall();
    for (const phone of ['abc', '0712 34', '12']) {
      expect(code(() => E.saveCustomer(d, owner(), { name: 'Njeri', phone }))).toBe('bad_phone');
      expect(code(() => E.saveSupplier(d, owner(), { id: ids.supplier, phone }))).toBe('bad_phone');
      expect(code(() => E.saveStaff(d, owner(), { name: 'Asha', phone }))).toBe('bad_phone');
      expect(code(() => E.saveBusiness(d, owner(), { phone }))).toBe('bad_phone');
    }
    for (const phone of ['', '0712 345 678', '020 222 3333', '+44 20 7946 0958']) expect(code(() => E.saveCustomer(d, owner(), { name: 'Njeri', phone }))).toBe('ok');
  });
});
describe('counting a crate late', () => {
  it('cannot hold less than what was already sold from it', () => {
    const { d, ids } = stall();
    let n = E.recordPurchase(d, owner(), { method: 'cash', lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', cost_kes: 1000 }] }).data;
    n = E.recordSale(n, seller(), { method: 'cash', items: [{ price_item_id: ids.piece, qty: 30 }] }).data;
    const crate = n.batches[n.batches.length - 1]!.id;
    expect(() => E.countReceived(n, owner(), crate, 20)).toThrow('30 mangoes from this crate are already sold or used');
    expect(productOnHand(E.countReceived(n, owner(), crate, 30), ids.mango)).toBe(0);
  });
});
describe('the report', () => {
  it('adds up: sales less every line under them is the profit, to the shilling', () => {
    const { d, ids } = stall();
    // Costs that end in thirds of a shilling.
    let n = E.recordPurchase(d, owner(), { method: 'cash', lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', qty: 70, cost_kes: 1000 }] }).data;
    n = E.recordSale(n, seller(), { method: 'cash', items: [{ price_item_id: ids.piece, qty: 1 }] }).data;
    n = E.recordSpoilage(n, seller(), { product_id: ids.mango, qty: 1, reason: 'imeoza' }).data;
    n = E.recordSpoilage(n, seller(), { product_id: ids.mango, qty: 1, reason: '', kind: 'give' }).data;
    n = E.recordExpense(n, owner(), { category: 'ice', amount_kes: 50 });
    const r = report(n, '2026-11-24', '2026-11-24');
    expect(r.cost_lost).toBe(r.spoiled_kes + r.given_kes + r.missing_kes);
    expect(r.profit).toBe(r.revenue - r.cost_sold - r.cost_lost - r.expenses);
  });
});
describe('the morning after', () => {
  it('fruit past its day is not called good to sell: sell cheap or throw away', () => {
    const { d, ids } = stall();
    const n = E.recordPurchase(d, owner(), { method: 'cash', lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', qty: 20, cost_kes: 400 }] }).data;
    const title = (day: string) => alerts(n, new Date(at(day, '10:00')), 'en').find((x) => x.key.startsWith('sell:'));
    const last = n.batches[n.batches.length - 1]!.sell_by;
    expect(title(last)?.title).toBe('Sell the mangoes today');
    expect(title(addDays(last, 1))).toMatchObject({ title: 'Mangoes past their day', body: '20 left. Sell cheap now, or throw away.' });
  });
});
