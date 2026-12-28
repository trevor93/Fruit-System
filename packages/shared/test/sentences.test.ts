// Everyday sentences that were once written wrong in the book, or to the wrong person. Each line names what must be understood.
import { beforeAll, describe, expect, it } from 'vitest';
import { makeDemo } from '../src/demo';
import { parseIntent } from '../src/intent';
import { runTool, vocabOf } from '../src/tools';
import type { FruitData } from '../src/types';

const now = new Date('2026-12-28T11:00:00.000Z');
let d: FruitData;
beforeAll(() => { d = makeDemo(now); }, 60_000);
const read = (s: string) => parseIntent(s, { now, vocab: vocabOf(d), suppliers: d.suppliers.map((x) => x.name) });
const say = (s: string, confirmed = false) => { const p = read(s); return runTool(d, p.call.tool, p.call.args, { actor: { id: d.staff[0]!.id, role: 'owner', kind: 'assistant' }, lang: p.lang, now, confirmed }); };

describe('what was said is what is understood', () => {
  it.each<[string, string, unknown]>([
    // Credit is never written as cash.
    ['Mama Achieng took 2 heaps of mango on credit', 'add_debt', { customer: 'Mama Achieng' }],
    ['Give Mama Achieng 3 mangoes on credit', 'add_debt', { customer: 'Mama Achieng' }],
    ['Mama Achieng amekopa embe tatu', 'add_debt', { customer: 'Mama Achieng' }],
    // Money that comes in from a customer.
    ['Mama Achieng ameleta 500', 'record_payment', { customer: 'Mama Achieng', amount_kes: 500 }],
    ['Received 500 from Mama Achieng', 'record_payment', { customer: 'Mama Achieng', amount_kes: 500 }],
    ['Got 500 from Mama Achieng by mpesa', 'record_payment', { customer: 'Mama Achieng', amount_kes: 500, method: 'mpesa' }],
    // Each fruit at its own cost, the transport beside it, and half a crate.
    ['Bought 2 crates of mangoes for 3000 and 1 crate of oranges for 900', 'record_purchase', { lines: [{ product: 'Mango', packs: 2, cost_kes: 3000 }, { product: 'Orange', packs: 1, cost_kes: 900 }] }],
    ['Bought 2 crates of mangoes for 3000 and transport 200', 'record_purchase', { lines: [{ product: 'Mango', packs: 2, cost_kes: 3000 }], transport_kes: 200 }],
    ['Bought two and a half crates of mangoes for 3000', 'record_purchase', { lines: [{ product: 'Mango', packs: 2.5, cost_kes: 3000 }] }],
    ['Got 3 crates of mangoes from Wakulima for 4500', 'record_purchase', { lines: [{ product: 'Mango', packs: 3, cost_kes: 4500 }] }],
    // Bought, but not fruit.
    ['Bought ice for 200', 'record_expense', { category: 'ice', amount_kes: 200 }],
    ['Nimenunua barafu ya 200', 'record_expense', { category: 'ice', amount_kes: 200 }],
    ['Threw away 5 mangoes', 'record_spoilage', { product: 'Mango', qty: 5 }],
    ['Tumetupa embe tano', 'record_spoilage', { product: 'Mango', qty: 5 }],
    // "A watermelon" is one watermelon, and the money belongs to all of it.
    ['Sold 2 heaps of mangoes and a watermelon for 480', 'record_sale', { items: [{ product: 'Mango', unit: 'heap', qty: 2 }, { product: 'Watermelon', qty: 1 }], said_kes: 480 }],
    ['2 fruit salads', 'record_sale', { items: [{ unit: 'cup', qty: 2 }] }],
  ])('%s', (s, tool, args) => { const { call } = read(s); expect(call.tool).toBe(tool); expect(call.args).toMatchObject(args as object); });
  it('"paid all her debt" has no amount, so nothing is guessed', () => { expect(read('Mama Achieng paid all her debt').call.tool).toBe('unknown'); });
});
describe('asked before it is written', () => {
  const asks = (s: string) => { const r = say(s); expect(r.data, r.text).toBe(d); expect(r.confirm, r.text).toBeTruthy(); return r.confirm as string; };
  it('a price that is not the price on the till', () => {
    expect(asks('Sold one watermelon for 250')).toMatch(/not KSh 250/);
    expect(asks('Sold 2 mangoes and 3 bananas for 100')).toMatch(/is KSh 90, not KSh 100/);
    expect(say('Sold 2 mangoes and 3 bananas for 90').ok).toBe(true);
    const r = say('Sold 2 mangoes and 3 bananas for 100', true);
    expect(r.text).toMatch(/KSh 90, cash/);
  });
  it('fruit in a sentence that may not be a sale', () => {
    for (const s of ['Returned 3 mangoes', 'Asha dropped 5 mangoes', 'Mteja amerudisha embe tatu', 'Put 5 mangoes aside for Mama Achieng', 'Sold 3 mangoes and 2 kiwis']) asks(s);
    for (const s of ['5 mangoes', 'Mango 5', 'Fungu mbili za embe, mpesa', 'Andika embe tatu', 'I just sold 5 mangoes']) expect(say(s).ok, s).toBe(true);
  });
  it('a sign is not the name of a new customer', () => { for (const s of ['% owes 500', 'of owes zabibu each %', '? owes 300']) { const r = say(s, true); expect(r.data, r.text).toBe(d); expect(r.text).toBeTruthy(); } });
  it('a crate is never sold at the price of one fruit', () => { const r = say('Sold 2 crates of mangoes for 4000'); expect(r).toMatchObject({ ok: false, ask: true }); expect(r.data).toBe(d); });
});
describe('a reminder goes to the one who was named', () => {
  it('writes one draft for one customer, and none for a name it does not know', () => {
    const r = say('Remind Mama Achieng about her debt');
    expect(r.ok, r.text).toBe(true);
    const added = r.data.outbox.filter((o) => !d.outbox.includes(o));
    expect(added).toHaveLength(1);
    expect(say('Remind Nobody Here about the debt').data).toBe(d);
  });
});
describe('it answers in the language it was spoken to', () => {
  it.each<[string, string]>([
    ['Mama Achieng ameleta 500', 'sw'], ['Nimeuza 3 mangoes cash', 'sw'], ['Sold embe tatu', 'sw'], ['Oda ya kesho', 'sw'],
    ['Bought 2 bunches of bananas for 800 from Soko Kuu', 'en'], ['Mama Achieng paid 500', 'en'], ['Paid Wakulima 2000', 'en'], ['Mia took 3 mangoes on credit', 'en'],
  ])('%s', (s, lang) => { expect(read(s).lang).toBe(lang); });
});
