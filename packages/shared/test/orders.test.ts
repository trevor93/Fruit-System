// Orders, lowered prices and the words for them: what the book writes, and what people read in both languages.
import { describe, expect, it } from 'vitest';
import { alerts } from '../src/alerts';
import { itemName, lineName, lineText } from '../src/catalogue';
import * as E from '../src/engine';
import { parseIntent } from '../src/intent';
import { balances } from '../src/ledger';
import { addDays, dayWords, plural, telLink, waLink } from '../src/money';
import { buyingPlan, reserved } from '../src/plan';
import { report } from '../src/reports';
import { lowered, productOnHand } from '../src/stock';
import { windowEnd, windowsLeft } from '../src/swtime';
import { placeOrder } from '../src/shop';
import { runTool, vocabOf } from '../src/tools';
import type { FruitData, Lang } from '../src/types';
import { at, NOW, owner, rider, seller, stall } from './helpers';

const day = '2026-11-24';
const stocked = () => {
  const { d, ids } = stall();
  const r = E.recordPurchase(d, owner(), { method: 'cash', lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', qty: 80, cost_kes: 800 }, { product_id: ids.grapes, packs: 1, pack: 'box', qty: 10_000, cost_kes: 3000 }, { product_id: ids.apple, packs: 1, pack: 'box', qty: 100, cost_kes: 1500 }] });
  return { d: r.data, ids };
};
const say = (d: FruitData, text: string, who = owner(), now = NOW, lang?: Lang) => {
  const p = parseIntent(text, { now: new Date(now), vocab: vocabOf(d) });
  return runTool(d, p.call.tool, p.call.args, { actor: { ...who, kind: 'assistant' }, lang: lang ?? p.lang, now: new Date(now) });
};
const lastOrder = (d: FruitData) => d.orders[d.orders.length - 1]!;

describe('orders by weight', () => {
  it.each([
    ['Order half a kilo of grapes for Mama Achieng tomorrow at 10am', 500, 300], ['Andika oda ya nusu kilo ya zabibu kwa Mama Achieng kesho saa nne', 500, 300],
    ['Order 1.5 kilos of grapes for Mama Achieng tomorrow', 1500, 900], ['Order 2 kilos of grapes for Mama Achieng tomorrow', 2000, 1200],
  ])('%s', (text, grams, kes) => {
    const { d, ids } = stocked();
    const r = say(d, text);
    expect(r.ok, r.text).toBe(true);
    const o = lastOrder(r.data);
    expect(o.total_kes).toBe(kes);
    expect(reserved(r.data, addDays(day, 1)).get(ids.grapes)).toBe(grams);
    // Packing takes the weight that was ordered, and the sale and the debt carry the same money.
    const packed = E.setOrderStatus(r.data, owner(), o.id, 'packed');
    expect(productOnHand(packed, ids.grapes)).toBe(10_000 - grams);
    const got = E.setOrderStatus(packed, owner(), o.id, 'collected');
    expect(balances(got.credit_ledger).get(ids.customer)).toBe(kes);
    expect(report(got, day, day).products.find((p) => p.product_id === ids.grapes)).toMatchObject({ revenue: kes, units: grams });
  });
  it('a kilo of fruit kept by the piece takes pieces, and the line keeps the weight', () => {
    const { d, ids } = stocked();
    const { data, order } = E.createOrder(d, owner(), { customer_id: ids.customer, items: [{ price_item_id: ids.appleKilo, qty: 1, grams: 750 }], scheduled_for: day, window: '12:00', pickup: true, placed_via: 'app' });
    expect(order.items[0]).toMatchObject({ qty: 1, price_kes: 210, grams: 750, units: [{ product_id: ids.apple, qty: 5 }] });
    const packed = E.setOrderStatus(data, owner(), order.id, 'packed');
    expect(productOnHand(packed, ids.apple)).toBe(95);
    expect(packed.sale_lines[packed.sale_lines.length - 1]).toMatchObject({ grams: 750, qty_units: 5, line_kes: 210 });
  });
});

describe('orders: days, times and who', () => {
  const make = (d: FruitData, customer_id: string, x: object = {}) => E.createOrder(d, owner(), { customer_id, items: [{ price_item_id: d.price_items[1]!.id, qty: 5 }], scheduled_for: day, window: '14:00', pickup: true, placed_via: 'app', ...x });
  it('refuses a day that has passed', () => { const { d, ids } = stocked(); expect(() => make(d, ids.customer, { scheduled_for: addDays(day, -1) })).toThrow('That day has passed'); });
  it('with no time said, today means the part of the day still to come', () => {
    const { d } = stocked();
    expect(lastOrder(say(d, 'Order 2 mangoes for Mama Achieng today', owner(), at(day, '15:10')).data).window).toBe('mchana');
    expect(lastOrder(say(d, 'Order 2 mangoes for Mama Achieng tomorrow', owner(), at(day, '15:10')).data).window).toBe('asubuhi');
  });
  it('the order page refuses a part of today that is over', () => {
    const { d, ids } = stocked();
    const o = { name: 'Otieno', phone: '0722000111', items: [{ id: ids.heap, qty: 1 }], day, window: 'asubuhi', pickup: true };
    expect(() => placeOrder(d, o, new Date(at(day, '13:00')))).toThrow('already over');
    expect(placeOrder(d, { ...o, window: 'mchana' }, new Date(at(day, '13:00'))).order.window).toBe('mchana');
    const far = E.saveBusiness(d, owner(), { settings: { ...d.businesses[0]!.settings, zone_fees: { Near: 50 } } });
    expect(() => placeOrder(far, { ...o, window: 'jioni', pickup: false, landmark: 'Gate' }, new Date(NOW))).toThrow('Choose how far');
    expect(placeOrder(far, { ...o, window: 'jioni', pickup: false, landmark: 'Gate', zone: 'Near' }, new Date(NOW)).order.fee_kes).toBe(50);
    expect(windowsLeft(day, new Date(at(day, '20:30')))).toEqual([]);
  });
  it('a packed order no longer reserves fruit: it has left the stock', () => {
    const { d, ids } = stocked();
    const { data, order } = make(d, ids.customer, { scheduled_for: addDays(day, 1) });
    expect(reserved(data, addDays(day, 1)).get(ids.mango)).toBe(20);
    expect(reserved(E.setOrderStatus(data, owner(), order.id, 'packed'), addDays(day, 1)).get(ids.mango)).toBeUndefined();
    expect(buyingPlan(data, addDays(day, 1)).lines).toEqual([]);
  });
  it('an order is late when its time is over, also the day after', () => {
    const { d, ids } = stocked();
    const { data } = make(d, ids.customer, { window: 'asubuhi' });
    const seen = (now: string) => alerts(data, new Date(now), 'en').find((a) => a.key.startsWith('order:'));
    expect(seen(at(day, '10:00'))).toMatchObject({ severity: 'warn', body: 'Due by 12:00.' });
    expect(seen(at(day, '12:30'))).toMatchObject({ severity: 'alarm', body: 'It is late.' });
    expect(seen(at(addDays(day, 1), '09:00'))).toMatchObject({ severity: 'alarm', body: 'It is late.' });
    expect(windowEnd('14:00')).toBe('14:30');
  });
  it('the switches decide: a rider given all orders sees them, a seller without "Choose the rider" cannot', () => {
    const { d, ids } = stocked();
    const { data, order } = make(d, ids.customer, { pickup: false });
    expect(() => E.setOrderStatus(data, rider(), order.id, 'packed')).toThrow('not on your list');
    expect(E.setOrderStatus(data, { ...rider(), permissions: { orders: true } }, order.id, 'packed').orders[0]!.status).toBe('packed');
    const mine = E.assignRider(data, seller(), order.id, 'rid');
    expect(E.setOrderStatus(mine, rider(), order.id, 'packed').orders[0]!.status).toBe('packed');
    expect(() => E.setOrderStatus(mine, rider(), order.id, 'cancelled')).toThrow('owner or a seller');
    expect(() => E.assignRider(data, { ...seller(), permissions: { assign: false } }, order.id, 'rid')).toThrow('Only the owner');
    expect(say(data, 'How much did we sell today?', { ...seller(), permissions: { see_money: false } }).ok).toBe(false);
    for (const x of ['My orders today', 'Oda zangu za leo']) expect(say(mine, x, rider())).toMatchObject({ ok: true, text: expect.stringMatching(/^(1 order,|Oda 1,)/) });
  });
});

describe('lowered prices', () => {
  const down = (key: 'mango' | 'grapes' | 'apple', milli: number) => { const { d, ids } = stocked(); return { d: E.markDown(d, owner(), d.batches.find((b) => b.product_id === ids[key])!.id, milli, true), ids }; };
  it('every tile of the fruit sells at its lower price, and nothing is dearer than before', () => {
    const { d, ids } = down('mango', 20_000);
    const at_ = (id: string) => lowered(d, d.price_items.find((i) => i.id === id)!);
    expect(at_(ids.piece)).toMatchObject({ price: 20, all: true });
    expect(at_(ids.heap)).toMatchObject({ price: 80, all: true });
    expect(at_(ids.kilo)).toBeNull();
    // 28 for one is 30 in five-shilling steps, and 4 × 28 is more than the heap's own 100: nothing on the till would change.
    expect(() => down('mango', 28_000)).toThrow('not lower than the price now');
    expect(at_(ids.appleKilo)).toBeNull();
    const a = down('apple', 30_000);
    expect(lowered(a.d, a.d.price_items.find((i) => i.id === a.ids.appleKilo)!)).toMatchObject({ price: 200 }); // 6.67 apples in a kilo
  });
  it('said to the assistant: the lower price when all of it is marked down, or when that price is said', () => {
    const { d, ids } = down('mango', 20_000);
    const r = say(d, 'Sold 2 heaps of mango');
    expect(r.text).toBe('Recorded: 2 × Mango heap of 4 at the lower price, KSh 160, cash.');
    expect(report(r.data, day, day).markdown.revenue).toBe(160);
    const fresh = E.recordPurchase(d, owner(at(day, '10:30')), { method: 'cash', lines: [{ product_id: ids.mango, packs: 1, pack: 'crate', qty: 80, cost_kes: 800 }] }).data;
    expect(say(fresh, 'Sold 2 heaps of mango').json).toMatchObject({ total_kes: 200 });
    expect(say(fresh, 'Nimeuza fungu mbili za themanini za embe')).toMatchObject({ ok: true, text: 'Nimeandika: 2 × Embe fungu la 4 kwa bei iliyopunguzwa, KSh 160, cash.' });
  });
});

describe('words', () => {
  it('names what was sold in both languages, by weight when it went on the scale', () => {
    const { d, ids } = stocked();
    const s = E.recordSale(d, owner(), { method: 'cash', items: [{ price_item_id: ids.heap, qty: 2 }, { price_item_id: ids.kilo, grams: 500 }, { price_item_id: ids.appleKilo, money: 100 }, { price_item_id: ids.cup, qty: 1 }] }).data;
    const text = (l: Lang) => s.sale_lines.map((x) => lineText(s, x, l));
    expect(text('en')).toEqual(['2 × Mango heap of 4', '500 g of grapes', '357 g of apples', '1 × Fruit salad cup']);
    expect(text('sw')).toEqual(['2 × Embe fungu la 4', 'Zabibu 500 g', 'Tufaha 357 g', '1 × Kikombe cha saladi']);
    // A heap that holds another number today, and a fruit with a new name: the old sale says what was in it.
    const later = E.saveProduct(E.savePriceItem(s, owner(), { id: ids.heap, qty: 5 }).data, owner(), { id: ids.mango, name_en: 'Apple mango' }).data;
    expect(lineName(later, later.sale_lines[0]!, 'en')).toBe('Apple mango heap of 4');
    expect(itemName(later, later.price_items.find((i) => i.id === ids.heap)!, 'en')).toBe('Apple mango heap of 5');
    const { data } = E.createOrder(d, owner(), { customer_id: ids.customer, items: [{ price_item_id: ids.heap, qty: 3 }, { price_item_id: ids.kilo, qty: 2 }], scheduled_for: day, window: '12:00', pickup: false, fee_kes: 50, placed_via: 'app' });
    expect(lastOrder(data).items.map((i) => lineText(data, i, 'sw'))).toEqual(['3 × Embe fungu la 4', 'Zabibu 2 kg']);
    const packed = E.setOrderStatus(data, owner(), lastOrder(data).id, 'packed');
    expect(packed.sale_lines.map((x) => lineText(packed, x, 'sw'))).toEqual(['3 × Embe fungu la 4', 'Zabibu 2 kg', '1 × Kupelekewa']);
  });
  it('says one of a thing as one, and dates and steps in words', () => {
    const { d, ids } = stocked();
    const one = E.addDebt(E.recordSale(d, owner(), { method: 'cash', items: [{ price_item_id: ids.piece }] }).data, owner(), ids.customer, 200);
    expect(say(one, 'How much did we sell today?').text).toContain('from 1 sale.');
    expect(say(one, 'Who owes me?').text).toMatch(/^1 customer owes KSh 200\./);
    const r = say(one, 'Order 3 heaps of mango for Mama Achieng tomorrow at 10am');
    expect(r.text).toBe('Order TM-1001 for Mama Achieng: 3 × Mango heap of 4, KSh 300, tomorrow at 10:00.');
    expect(say(r.data, 'TM-1001 imepakiwa').text).toBe('Oda TM-1001: imepakiwa.');
    expect(say(r.data, 'TM-1001 is on the way').text).toBe('Order TM-1001: on the way.');
    expect([plural(1, 'day'), plural(2, 'day'), dayWords(addDays(day, 3), day), dayWords('2027-03-01', day)]).toEqual(['1 day', '2 days', 'Fri, 27 Nov', 'Mon, 1 Mar 2027']);
  });
});

describe('phone numbers', () => {
  it.each(['0712 345 678', '+254712345678', '712345678', '254712345678'])('%s is kept in one form, whoever adds it', (phone) => {
    const { d } = stocked();
    for (const data of [E.saveCustomer(d, seller(), { name: 'New One', phone }).data, runTool(d, 'add_customer', { name: 'New One', phone }, { actor: owner(), lang: 'en', now: new Date(NOW) }).data]) expect(data.customers[data.customers.length - 1]!.phone).toBe('254712345678');
    expect(E.saveSupplier(d, owner(), { name: 'S', phone }).data.suppliers.pop()!.phone).toBe('254712345678');
    expect(telLink(phone)).toBe('tel:+254712345678');
    expect(waLink(phone, 'x')).toBe('https://wa.me/254712345678?text=x');
  });
  it('dials another kind of number as it was typed', () => expect(telLink('020 123 4567')).toBe('tel:0201234567'));
});
describe('an order cancelled by mistake', () => {
  it('comes back with an undo to the day it was packed and the person who packed it', () => {
    const { d, ids } = stocked();
    const o = E.createOrder(d, owner(), { customer_id: ids.customer, items: [{ price_item_id: ids.heap, qty: 3 }], scheduled_for: day, window: '16:00', pickup: true, placed_via: 'phone' });
    const packed = E.setOrderStatus(o.data, seller(), o.order.id, 'packed');
    const next = addDays(day, 1);
    const off = E.setOrderStatus(packed, owner(at(next, '09:00')), o.order.id, 'cancelled');
    const back = E.undoLast(off, owner(at(next, '09:01'))).data;
    for (const x of [day, next]) expect(report(back, x, x), x).toEqual(report(packed, x, x));
    expect(E.orderSale(back, o.order.id)?.staff_id).toBe('sel');
    expect(productOnHand(back, ids.mango)).toBe(productOnHand(packed, ids.mango));
    // The fruit has gone to someone else since: the order is written again from what is left.
    const all = E.recordSale(off, seller(at(next, '09:00')), { method: 'cash', items: [{ price_item_id: ids.piece, qty: productOnHand(off, ids.mango) }] }).data;
    expect(productOnHand(E.undoLast(all, owner(at(next, '09:01'))).data, ids.mango)).toBe(0);
  });
});
