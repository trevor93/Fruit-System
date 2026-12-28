// Amounts said to the assistant: pieces, kilos, grams, crates, or no amount at all. Never a wrong amount in the book.
import { beforeAll, describe, expect, it } from 'vitest';
import { makeDemo } from '../src/demo';
import { alerts } from '../src/alerts';
import { bought, brief } from '../src/briefs';
import * as E from '../src/engine';
import { answerTo, parseIntent, parseItems } from '../src/intent';
import { buyingPlan } from '../src/plan';
import { openBatches, productOnHand } from '../src/stock';
import { findNumbers } from '../src/swnum';
import { runTool, vocabOf, type ToolResult } from '../src/tools';
import type { FruitData } from '../src/types';
import { at, NOW, onlyBatch, owner, stall } from './helpers';

const now = new Date('2026-12-28T08:00:00.000Z'); // Monday 11:00
let book: FruitData;
beforeAll(() => {
  book = makeDemo(now);
  for (const [key, qty, cost] of [['mango', 80, 1600], ['grapes', 5040, 2016], ['orange', 100, 500]] as const) book = onlyBatch(book, key, qty, cost, at('2026-12-28', '05:30'));
}, 60_000);
const say = (s: string, d = book, confirmed = false): ToolResult => {
  const p = parseIntent(s, { now, vocab: vocabOf(d) });
  return runTool(d, p.call.tool, p.call.args, { actor: { id: d.staff.find((x) => x.role === 'owner')!.id, role: 'owner', kind: 'assistant' }, lang: p.lang, now, confirmed });
};
const reply = (r: ToolResult, s: string) => { const c = answerTo(r.next!, s, vocabOf(r.data)); return c && runTool(r.data, c.tool, c.args, { actor: owner(now.toISOString()), lang: 'en', now }); };
const stock = (d: FruitData, key: string) => productOnHand(d, d.products.find((p) => p.key === key)!.id);
const change = (r: ToolResult, key: string, from = book) => stock(r.data, key) - stock(from, key);

describe('fruit kept by weight is said and saved in kilos', () => {
  it('says the estimate in kilos and asks for a weight', () => {
    expect(say('Bought 2 crates of grapes for 4000').text).toBe('Recorded: 2 crates of grapes, KSh 4,000. I used an estimate of 10.08 kg. How much did it weigh?');
    expect(say('Nimenunua kreti mbili za zabibu kwa elfu nne').text).toBe('Nimeandika: zabibu kreti 2, KSh 4,000. Nimetumia makadirio ya 10.08 kg. Zilikuwa kilo ngapi?');
    expect(say('Bought 2 crates of mangoes for 3000').text).toBe('Recorded: 2 crates of mangoes, KSh 3,000. I used an estimate of 160. How many did you count?');
    expect(say('Bought 1 crate of grapes for 1900, 1 crate of mangoes for 1500').text).toContain('I used an estimate of 5.04 kg of grapes and 80 mangoes. How many did you count?');
    expect(say('Nimenunua kreti moja ya zabibu kwa 1900, kreti moja ya embe kwa 1500').text).toContain('Nimetumia makadirio ya zabibu 5.04 kg na embe 80. Umehesabu ngapi?');
  });
  it.each(['The crate has 10 kilos of grapes', 'The crate has 10kg of grapes', 'I weighed 10 kilos of grapes', 'The crate has 10000 grams of grapes', 'Kreti ina kilo kumi za zabibu', 'Nimepima kilo kumi za zabibu', 'Zabibu zina kilo kumi'])('counts the crate: %s', (s) => {
    const buy = say('Bought 2 crates of grapes for 4000').data;
    expect(change(say(s, buy), 'grapes')).toBe(10_000);
  });
  it.each([['2 kilos of grapes spoiled', 2000], ['Half a kilo of grapes spoiled', 500], ['500g of grapes spoiled', 500], ['3 grapes spoiled', 3000], ['Two and a half kilos of grapes spoiled', 2500], ['Kilo moja na nusu ya zabibu imeoza', 1500], ['Gramu mia tano za zabibu zimeoza', 500]])('spoils the right weight: %s', (s, g) => expect(change(say(s), 'grapes')).toBe(-g));
  it.each(['Bought 10 kilos of grapes for 4000', 'Bought 10 grapes for 4000', 'Nimenunua kilo kumi za zabibu kwa elfu nne'])('buys by the kilo: %s', (s) => {
    const r = say(s);
    expect(change(r, 'grapes')).toBe(10_000);
    expect(openBatches(r.data, r.data.products.find((p) => p.key === 'grapes')!.id).pop()!.unit_cost_kes_milli).toBe(400);
  });
  it('says what is missing in kilos: the assistant, the evening message and the alert', () => {
    const r = say('I counted 2 kilos of grapes and 3 mangoes');
    expect(r.text).toMatch(/^Counted\. 3\.04 kg of grapes and 77 mangoes missing, about KSh [\d,]+\.$/);
    expect(brief(r.data, 'evening', now, 'en').join(' ')).toContain('Missing at the count: 3.04 kg of grapes and 77 mangoes, about');
    expect(brief(r.data, 'evening', now, 'sw').join(' ')).toContain('Hazipo kwenye hesabu: zabibu 3.04 kg na embe 77, karibu');
    expect(alerts(r.data, now, 'en').some((a) => a.title === '3.04 kg of grapes and 77 mangoes missing')).toBe(true);
    expect(say('I counted 82 mangoes').text).toBe('Counted. 2 mangoes more than was written. Corrected.');
  });
  it('says what orders need in kilos, and nothing for less than one', () => {
    const o = say('Order of 2 kilos of grapes for Mama Achieng tomorrow').data;
    const rows = (say('What should I buy tomorrow?', { ...o, batches: o.batches.filter((b) => o.products.find((p) => p.id === b.product_id)?.key !== 'grapes') }).card as { rows: Array<{ label: string; sub?: string }> }).rows;
    expect(rows.find((x) => x.label === 'Grapes')?.sub).toMatch(/, 2 kg for orders$/);
    expect(rows.every((x) => !/ 0 for orders/.test(x.sub ?? ''))).toBe(true);
  });
});
describe('fruit kept by the piece, said in kilos', () => {
  it('turns kilos into pieces when one has a known weight, and asks when it has none', () => {
    expect(change(say('Bought 10 kilos of oranges for 900'), 'orange')).toBe(56);
    expect(say('Bought 10 kilos of oranges for 900').text).toBe('Recorded: 56 oranges (10 kg), KSh 900.');
    expect(change(say('1 kilo of oranges spoiled'), 'orange')).toBe(-6);
    expect(stock(say('I counted 2 kilos of oranges').data, 'orange')).toBe(11);
    expect(say('1 kilo of mangoes spoiled')).toMatchObject({ ok: false, ask: true, text: 'I count mangoes one by one. How many are there?' });
  });
  it('marks a kilo down to the price that was said', () => {
    const r = say('Mark down the oranges to 100 a kilo');
    const kilo = book.price_items.find((i) => i.label === 'Orange per kilo')!;
    const [batch] = openBatches(r.data, kilo.product_id!);
    expect(E.priceLine(r.data, { price_item_id: kilo.id, grams: 1000, batch_id: batch!.id }).line_kes).toBe(100);
  });
});
describe('no amount', () => {
  it.each(['Grapes spoiled', 'Mangoes spoiled', 'Zabibu zimeoza', 'I counted the mangoes', 'Bought mangoes for 3000', 'Bought grapes for 4000', 'The crate has 200 grapes'])('asks and writes nothing: %s', (s) => {
    const r = say(s);
    expect(r).toMatchObject({ ok: false, ask: true });
    expect(r.text).toMatch(/How many|ngapi/);
    expect(r.data).toBe(book);
  });
  it('takes the answer on its own', () => {
    const buy = say('Bought 2 crates of grapes for 4000');
    for (const s of ['10 kilos', '10', '10kg', 'kilo kumi', 'It weighed 10 kilos', '10 kilos of grapes', 'Zilikuwa kilo kumi']) expect(change(reply(buy, s)!, 'grapes'), s).toBe(10_000);
    expect(change(reply(say('Grapes spoiled'), 'half a kilo')!, 'grapes')).toBe(-500);
    expect(change(reply(say('Mangoes spoiled'), '3')!, 'mango')).toBe(-3);
    expect(change(reply(say('Bought mangoes for 3000'), '2 crates')!, 'mango')).toBe(160);
    expect(change(reply(say('Bought grapes for 4000'), '10 kilos')!, 'grapes')).toBe(10_000);
    expect(stock(reply(say('I counted the mangoes'), '5')!.data, 'mango')).toBe(5);
  });
  it('knows a new sentence from an answer', () => {
    const buy = say('Bought 2 crates of mangoes for 3000');
    for (const s of ['Five mangoes', 'Sold 150 mangoes', 'What must sell today?', '3 bananas', '10 avocados, M-Pesa', '2 crates']) expect(answerTo(buy.next!, s, vocabOf(book)), s).toBeNull();
    expect(answerTo(buy.next!, '150 mangoes', vocabOf(book))).toMatchObject({ tool: 'count_received', args: { counted: 150 } });
  });
});
describe('numbers and two things in one sentence', () => {
  it.each([['thirteen', 13], ['fourteen', 14], ['sixteen', 16], ['seventeen', 17], ['eighteen', 18], ['nineteen', 19], ['one hundred and nineteen', 119]])('%s', (s, n) => expect(findNumbers(s)[0]?.value).toBe(n));
  it('keeps the half with the fruit it belongs to', () => {
    expect(parseItems('5 mangoes and half a kilo of grapes')).toMatchObject([{ product: 'Mango', qty: 5 }, { product: 'Grapes', grams: 500 }]);
    expect(parseItems('embe tatu na nusu kilo ya zabibu')).toMatchObject([{ product: 'Mango', qty: 3 }, { product: 'Grapes', grams: 500 }]);
    expect(parseItems('two and a half kilos of grapes')).toMatchObject([{ product: 'Grapes', grams: 2500 }]);
  });
});
describe('fruit bought loose', () => {
  const buy = (line: Partial<E.BuyLineInput>, product = 'mango' as 'mango' | 'grapes') => { const { d, ids } = stall(); return { ids, ...E.recordPurchase(d, owner(), { method: 'cash', lines: [{ product_id: ids[product], packs: 1, pack: 'piece', cost_kes: 800, ...line }] }) }; };
  it('writes 8 pieces as 8, and plans pieces, not packs of 8', () => {
    const { data: first, ids } = buy({ packs: 8 });
    let data = first;
    expect(data.purchase_lines[0]).toMatchObject({ packs: 8, qty_received: 8 });
    expect(bought(data, data.purchase_lines[0]!, 'en')).toBe('8 pieces');
    expect(bought(data, { ...data.purchase_lines[0]!, packs: 1 }, 'en')).toBe('8 pieces'); // as older rows were written
    data = E.recordSale(data, owner(), { method: 'cash', items: [{ price_item_id: ids.piece, qty: 6 }] }).data;
    const o = E.createOrder(data, owner(), { customer_id: ids.customer, items: [{ price_item_id: ids.piece, qty: 5 }], scheduled_for: '2026-11-25', window: 'asubuhi', pickup: true, placed_via: 'app' }).data;
    const [line] = buyingPlan(o, '2026-11-25').lines;
    expect(line!.units).toBe(line!.packs);
    expect(line!.cost_kes).toBe(line!.packs * 100);
  });
  it('never takes one kilo fruit for one gram', () => expect(() => buy({}, 'grapes')).toThrow('How many kilos'));
  it('learns the size of a crate that is counted later', () => {
    const { data, ids } = buy({ pack: 'crate' });
    expect(E.lastPackSize(data, ids.mango, 'crate')).toBeNull();
    expect(E.lastPackSize(E.countReceived(data, owner(at('2026-11-24', '11:00')), data.batches[0]!.id, 74), ids.mango, 'crate')).toBe(74);
    expect(NOW).toBeTruthy();
  });
});
