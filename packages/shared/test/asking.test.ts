// What people ask the assistant: a question is answered from the book and never writes, and what they say is not taken for something else.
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

describe('a question, a "not" and a "will" never write', () => {
  it.each([
    'How much is a kilo of grapes?', 'How much are 3 mangoes?', 'Bei ya embe tatu ni ngapi?', 'Who bought 3 mangoes?', 'Which seller sold 5 bananas?', 'When did we buy 2 crates of mangoes?', 'Did we sell 3 mangoes?', 'Nani amenunua embe tatu?',
    'We did not sell 3 mangoes', "I didn't buy 2 crates of mangoes", 'Hatujauza embe tatu', 'Sikuuza ndizi mbili', 'I will sell 3 mangoes', 'Nitanunua kreti mbili za embe', 'We are going to buy 2 crates of mangoes', 'Mama Achieng has not paid 200', 'How much does Mama Achieng owe for 3 mangoes?',
  ])('%s', (s) => {
    const p = read(s);
    const r = p.call.tool === 'unknown' ? null : say(s, true);
    expect(r?.data ?? d, `${p.call.tool}: ${r?.text}`).toBe(d);
  });
});
describe('questions get the answer they ask for', () => {
  it.each<[string, RegExp]>([
    ['How much did we sell today?', /^Today: KSh [\d,]+ from \d+ sales/], ['Leo tumepata pesa ngapi?', /^Leo: KSh/], ['Mauzo ya jana', /^Jana: KSh/], ['Total sales this month', /^The last 30 days: KSh/], ['How many mangoes did we sell today?', /^Today: \d+ mango(es)? sold, KSh/],
    ['How many mangoes do we have?', /^Mango: \d+\.$/], ['Tuna embe ngapi?', /^Embe: \d+\.$/], ['Do we have grapes?', /^Grapes: [\d.]+ kg\.$/], ['Stoo', /^Embe: /], ['How much is a kilo of grapes?', /^Grapes per kilo: KSh 600\.$/], ['Bei ya embe ni ngapi?', /^Embe: KSh 30, Embe fungu la 4: KSh 100\.$/],
    ['How much does Mama Achieng owe?', /^Mama Achieng (owes KSh [\d,]+|owes nothing)\.$/], ['Deni la Mama Achieng ni ngapi?', /^Mama Achieng (anadaiwa KSh|hadaiwi)/], ['Mama Achieng anadaiwa ngapi?', /^Mama Achieng (anadaiwa KSh|hadaiwi)/], ['Nani hajalipa?', /^Wateja? \d+/], ['What do I owe suppliers?', /^You owe KSh/],
    ['What is my profit today?', /Profit KSh/], ['Tunda gani linaleta faida zaidi wiki hii?', /faida zaidi/], ['Nini kimeoza wiki hii?', /^Zilizooza: KSh/], ['When does my permit expire?', /^Business permit: due on [A-Z][a-z]+, \d+ [A-Z][a-z]+/], ['Orders for tomorrow', /^\d+ orders?, KSh|There are no orders/], ['Any alerts?', /./], ['Is the cash right?', /box should hold|Expected/],
  ])('%s', (s, want) => { const r = say(s); expect(r.ok, r.text).toBe(true); expect(r.text).toMatch(want); expect(r.data).toBe(d); });
});
describe('said once, written as it was meant', () => {
  it.each<[string, string, RegExp]>([
    ['We ate 2 mangoes', 'record_spoilage', /2 mangoes for yourselves/], ['Tumekula embe mbili', 'record_spoilage', /Embe 2 mmekula/], ['I gave away 3 bananas', 'record_spoilage', /3 bananas given away/], ['Nimegawa ndizi tatu', 'record_spoilage', /Ndizi mbivu 3 zimegawiwa/], ['3 mangoes were eaten by insects', 'record_spoilage', /3 mangoes spoiled/],
    ['Paid 200 for transport', 'record_expense', /transport, KSh 200/], ['Nimelipa Wakulima elfu mbili', 'pay_supplier', /amelipwa KSh 2,000/], ['Paid Wakulima 2000', 'pay_supplier', /Paid Wakulima Demo Traders KSh 2,000/], ['Nimelipa kodi ya kibanda 3000', 'record_expense', /kodi ya kibanda, KSh 3,000/], ['Mama Achieng has paid 100 by mpesa', 'record_payment', /Mama Achieng paid KSh 100, M-Pesa/],
    ['Make 10 fruit salad cups', 'make_cups', /10 × Fruit salad cup made/], ['Add a new customer Otieno 0722 123 456', 'add_customer', /Added Otieno/],
  ])('%s', (s, tool, want) => { expect(read(s).call.tool).toBe(tool); expect(say(s).text).toMatch(want); });
  it('food eaten or given away takes no money', () => { const r = say('We ate 2 mangoes'); expect([r.data.sales.length, r.data.expenses.length]).toEqual([d.sales.length, d.expenses.length]); });
  it('offers to add a customer the book does not have, and does it after a yes', () => {
    const s = 'Njoki Mpya took 2 heaps of mango on credit';
    const first = say(s);
    expect(first).toMatchObject({ ok: false, confirm: expect.stringContaining('Shall I add them as a new customer') });
    const r = say(s, true);
    expect(r.ok, r.text).toBe(true);
    expect(r.data.customers.length).toBe(d.customers.length + 1);
    expect(r.data.credit_ledger[r.data.credit_ledger.length - 1]).toMatchObject({ type: 'charge', customer_id: r.data.customers[r.data.customers.length - 1]!.id });
  });
});
