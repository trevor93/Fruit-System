// Undo: whatever was done last, and only that, goes back, and every figure is what it was (9.9).
import { beforeAll, describe, expect, it } from 'vitest';
import { makeDemo } from '../src/demo';
import { alerts } from '../src/alerts';
import { dayMoney } from '../src/cash';
import * as E from '../src/engine';
import { parseIntent } from '../src/intent';
import { balances, debtors, supplierBalances } from '../src/ledger';
import { addDays, businessDay } from '../src/money';
import { buyingPlan } from '../src/plan';
import { report } from '../src/reports';
import { productOnHand } from '../src/stock';
import { runTool, vocabOf } from '../src/tools';
import type { FruitData, ID, Role } from '../src/types';

const start = new Date('2026-12-28T08:00:00.000Z');
const later = (min: number) => new Date(start.getTime() + min * 60_000);
const today = businessDay(start);
let book: FruitData;
beforeAll(() => { book = makeDemo(start); }, 60_000);
const who = (role: Role): ID => book.staff.find((s) => s.role === role)!.id;
const as = (role: Role, min: number): E.Actor => ({ id: who(role), role, kind: 'staff', now: later(min).toISOString() });
const say = (d: FruitData, s: string, min: number, role: 'owner' | 'seller' = 'owner') => {
  const p = parseIntent(s, { now: later(min), vocab: vocabOf(d) });
  return runTool(d, p.call.tool, p.call.args, { actor: { id: who(role), role, kind: 'assistant' }, lang: p.lang, now: later(min), confirmed: true });
};
/** Every figure somebody looks at. */
const figures = (d: FruitData) => {
  const r = report(d, addDays(today, -6), today);
  const m = (x: Map<ID, number>) => Object.fromEntries([...x].filter(([, v]) => v !== 0).sort());
  return {
    stock: Object.fromEntries(d.products.map((p) => [p.name_en, productOnHand(d, p.id)])), debts: m(balances(d.credit_ledger)), owed: m(supplierBalances(d.supplier_ledger)), box: dayMoney(d, today, null),
    report: { ...r, products: r.products.map(({ product_id, revenue, cost, units, spoiled, received }) => ({ product_id, revenue, cost, units, spoiled, received })).sort((x, y) => x.product_id.localeCompare(y.product_id)), suppliers: r.suppliers.map((s) => [s.supplier_id, s.bought_kes, s.received]) },
    orders: d.orders.map((o) => [o.code, o.status, o.payment_status, o.method]), prices: d.price_items.map((i) => i.price_kes), lower: d.batches.map((b) => b.markdown_unit_kes_milli).filter(Boolean), costs: d.batches.map((b) => b.unit_cost_kes_milli).slice(0, book.batches.length),
    mpesa: d.mpesa_txns.map((t) => t.status), waiting: d.sales.filter((s) => s.mpesa_status === 'pending' && !s.void_of).length - d.sales.filter((s) => s.void_of && d.sales.find((x) => x.id === s.void_of)?.mpesa_status === 'pending').length,
    drafts: d.outbox.filter((o) => o.status === 'draft' && !o.deleted_at).length, licences: d.compliance_items.map((c) => c.next_due_on), reminders: debtors(d.customers, d.credit_ledger, today).map((x) => [x.party.name, x.balance, x.tone]),
    plan: buyingPlan(d, addDays(today, 1)), alerts: alerts(d, later(30), 'en').map((x) => x.title), pricePieces: ['crate', 'piece'].map((k) => E.lastPackSize(d, d.products[0]!.id, k as 'crate')),
  };
};
const same = (before: FruitData, after: FruitData) => expect({ ...figures(after), orders: figures(after).orders.slice(0, before.orders.length) }).toEqual(figures(before));

describe('undo after anything said to the assistant', () => {
  it.each([
    ['Sold three heaps of mango cash', /^the sale|sale of KSh/], ['Sold 1 heap of bananas mpesa', /sale/], ['Baba Kevin took 1 heap of mangoes on credit', /sale/], ['Sold 30 watermelon cups', /sale/],
    ['Bought 2 crates of mangoes for 3000, transport 200', /what you bought/], ['Bought 2 crates of mangoes from Wakulima for 3000 on credit', /what you bought/], ['Bought 8 watermelons for 1440', /what you bought/],
    ['Six mangoes spoiled', /6 mangoes thrown away/], ['I counted 3 mangoes and 200 oranges', /stock count/], ['We made 20 cups of salad', /20 fruit salad cups made/],
    ['Credit for Baba Kevin 500', /debt of KSh 500, Baba Kevin/], ['Mama Achieng paid 1000 by M-Pesa', /payment of KSh 1,000 from Mama Achieng/], ['Mama Achieng paid 1000', /payment/],
    ['I paid supplier Wakulima 500', /payment of KSh 500 to Wakulima/], ['Expense: transport 300', /expense of KSh 300/], ['Mark down the bananas to 2 for 10', /lower price/], ['Set the price of a heap of mangoes to 120', /new price/],
    ['Order of 2 heaps of mangoes for Mama Achieng tomorrow at 10am', /order TM-/], ['Send reminders', /messages/],
  ])('%s', (s, what) => {
    const did = say(book, s, 1);
    expect(did.ok, did.text).toBe(true);
    expect(did.data).not.toBe(book);
    const u = say(did.data, 'Undo', 2);
    expect(u.text).toMatch(what);
    same(book, u.data);
  });
  it('takes back each step of an order, one at a time', () => {
    const open = book.orders.find((o) => o.status === 'new')!;
    const chain = [book];
    for (const [i, s] of ['packed', 'on the way', 'delivered', 'paid cash'].entries()) { const r = say(chain[i]!, `Order ${open.code} ${s}`, i + 1); expect(r.ok, r.text).toBe(true); chain.push(r.data); }
    let d = chain[4]!;
    for (let i = 3; i >= 0; i--) { const u = say(d, 'Undo', 9 - i); expect(u.text).toContain(open.code); d = u.data; same(chain[i]!, d); }
    // And forward again: it is charged and paid once.
    const again = say(say(d, `Order ${open.code} delivered`, 10).data, `Order ${open.code} paid cash`, 11).data;
    expect(balances(again.credit_ledger).get(open.customer_id) ?? 0).toBe(balances(book.credit_ledger).get(open.customer_id) ?? 0);
  });
  it('brings a cancelled order back as it was', () => {
    const open = book.orders.find((o) => o.status === 'packed')!;
    const gone = say(book, `Order ${open.code} cancelled`, 1).data;
    expect(gone.orders.find((o) => o.id === open.id)!.status).toBe('cancelled');
    const back = say(gone, 'Undo', 2).data;
    expect(back.orders.find((o) => o.id === open.id)!.status).toBe('packed');
    expect(figures(back).stock).toEqual(figures(book).stock);
    expect(E.orderSale(back, open.id)).toBeTruthy();
  });
  it('knows what to take back, and what is no undo at all', () => {
    const sold = say(book, 'Sold 1 heap of bananas', 1).data;
    const after = say(sold, 'Expense: transport 300', 2).data;
    expect(say(after, 'Undo the last sale', 3).text).toBe('Undone: the sale of KSh 50.');
    expect(say(after, 'Futa mauzo ya mwisho', 3).text).toBe('Nimebatilisha: mauzo ya KSh 50.');
    expect(say(after, 'Undo', 3).text).toBe('Undone: the expense of KSh 300.');
    const o = book.orders.find((x) => x.status === 'new')!;
    expect(say(after, `Futa oda ${o.code}`, 3).data.orders.find((x) => x.id === o.id)!.status).toBe('cancelled');
    for (const s of ['Mauzo ya mwisho', 'Rudisha bei ya kawaida', 'Ondoa embe tatu']) expect(parseIntent(s, { now: start }).call.tool, s).not.toBe('undo_last_action');
  });
  it('says it in Kiswahili', () => {
    expect(say(say(book, 'Embe sita zimeoza', 1).data, 'Futa', 2).text).toBe('Nimebatilisha: embe 6 zilizotupwa.');
    expect(say(say(book, 'Nimenunua kreti mbili za embe kwa elfu tatu', 1).data, 'Futa', 2).text).toBe('Nimebatilisha: ununuzi wa mwisho.');
  });
});
describe('undo takes back the right thing', () => {
  const debtor = () => debtors(book.customers, book.credit_ledger, today)[0]!;
  it('settled orders wait for their money again', () => {
    const o = book.orders.find((x) => x.status === 'delivered' && x.payment_status !== 'paid' && (balances(book.credit_ledger).get(x.customer_id) ?? 0) >= x.total_kes)!;
    const paid = E.recordPayment(book, as('owner', 1), o.customer_id, balances(book.credit_ledger).get(o.customer_id)!, 'cash');
    expect(paid.orders.find((x) => x.id === o.id)!.payment_status).toBe('paid');
    const u = E.undoLast(paid, as('owner', 2)).data;
    expect(u.orders.find((x) => x.id === o.id)!.payment_status).not.toBe('paid');
    expect(dayMoney(u, today, null).cashPayments).toBe(dayMoney(book, today, null).cashPayments);
  });
  it('the Undo on a message takes back its own action, though something newer happened', () => {
    const c = debtor().party.id;
    const a = E.addDebt(book, as('seller', 1), c, 50, '', true);
    const b = E.recordExpense(a, as('owner', 1.5), { category: 'water', amount_kes: 70 });
    const u = E.undoLast(b, as('seller', 1.6), { at: later(1).toISOString() });
    expect(balances(u.data.credit_ledger).get(c)).toBe(debtor().balance);
    expect(u.data.expenses.filter((e) => !e.deleted_at)).toHaveLength(book.expenses.filter((e) => !e.deleted_at).length + 1);
    expect(() => E.undoLast(u.data, as('seller', 1.7), { at: later(1).toISOString() })).toThrow('nothing to undo');
  });
  it('own use and gifts go back too, not the sale before them', () => {
    for (const kind of ['own_use', 'give'] as const) {
      const sold = say(book, 'Sold 1 heap of bananas', 1, 'seller').data;
      const ate = E.recordSpoilage(sold, as('seller', 2), { product_id: book.products.find((p) => p.key === 'mango')!.id, qty: 2, reason: '', kind }).data;
      same(sold, E.undoLast(ate, as('seller', 3)).data);
    }
  });
  it('a crate that was counted is an estimate again', () => {
    const buy = say(book, 'Bought 2 crates of mangoes for 3000', 1).data;
    for (const n of [150, 160]) {
      const u = E.undoLast(E.countReceived(buy, as('owner', 2), buy.batches[buy.batches.length - 1]!.id, n), as('owner', 3)).data;
      expect(u.batches[u.batches.length - 1]).toEqual(buy.batches[buy.batches.length - 1]);
      same(buy, u);
    }
  });
  it('an M-Pesa payment given to the wrong debt is free again', () => {
    const t = book.mpesa_txns.find((x) => x.status === 'unmatched')!;
    const m = E.applyMatch(book, as('owner', 1), t.id, { type: 'debt', id: debtor().party.id, confidence: 1, why: 'person' });
    expect(balances(m.credit_ledger).get(debtor().party.id)).toBe(debtor().balance - t.amount_kes);
    same(book, E.undoLast(m, as('owner', 2)).data);
  });
  it('the owner prices a purchase and takes it back', () => {
    const buy = E.recordPurchase(book, as('seller', 1), { method: 'cash', lines: [{ product_id: book.products[0]!.id, packs: 1, pack: 'crate' }] });
    const line = buy.data.purchase_lines[buy.data.purchase_lines.length - 1]!;
    same(buy.data, E.undoLast(E.pricePurchase(buy.data, as('owner', 2), buy.purchase_id, { [line.id]: 1500 }), as('owner', 3)).data);
  });
  it('fruit from the purchase that is already sold keeps the purchase', () => {
    const p = book.products.find((x) => x.key === 'mango')!;
    const buy = say(book, 'Bought 2 crates of mangoes for 3000', 1).data;
    const sold = E.recordSpoilage(buy, as('seller', 1.5), { product_id: p.id, qty: productOnHand(book, p.id) + 1, reason: 'imeoza' }).data;
    expect(() => E.undoLast(sold, as('owner', 2), { at: later(1).toISOString() })).toThrow('already sold or used');
  });
  it('a closed day is not half undone, and a second undo goes one further back', () => {
    const one = say(book, 'Six mangoes spoiled', 1, 'seller').data;
    const two = say(one, 'Sold 1 heap of bananas', 1.5, 'seller').data;
    const u1 = say(two, 'Undo', 2, 'seller').data;
    same(one, u1);
    same(book, say(u1, 'Undo', 2.5, 'seller').data);
    const shut = E.closeDay(book, as('owner', 1), { opening_float: 0, counted_cash: 0, counts: [{ product_id: book.products[0]!.id, counted: 1 }] }).data;
    expect(() => E.undoLast(shut, as('owner', 2))).toThrow('The day is closed');
  });
});
