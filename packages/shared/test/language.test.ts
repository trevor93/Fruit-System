import { describe, expect, it } from 'vitest';
import { findNumbers, parseSwNumber } from '../src/swnum';
import { dayOffset, parseTimeOfDay, swahiliHour } from '../src/swtime';
import { parseIntent, parseItems } from '../src/intent';
import { parseMpesaSms } from '../src/mpesa';

const now = new Date('2026-11-24T07:00:00.000Z'); // Tuesday 10:00
const call = (s: string) => parseIntent(s, { now }).call;

describe('numbers', () => {
  it.each([['ishirini na tano', 25], ['mia nne hamsini', 450], ['elfu moja na mia mbili', 1200], ['elfu tatu', 3000], ['sabini na tano', 75], ['soo', 100], ['rwabe', 200], ['mbao', 20], ['finje', 50], ['thao', 1000], ['1,200', 1200], ['2k', 2000], ['three hundred', 300]])('%s is %d', (s, v) => expect(parseSwNumber(s)?.value).toBe(v));
  it('finds two', () => expect(findNumbers('mbili kwa ishirini').map((x) => x.value)).toEqual([2, 20]));
});
describe('Kiswahili time (Appendix C)', () => {
  it.each([[10, 'asubuhi', 4], [12, 'asubuhi', 6], [3, 'asubuhi', 9], [6, 'mchana', 12], [8, 'mchana', 14], [10, 'jioni', 16], [1, 'jioni', 19], [1, 'usiku', 19], [4, 'usiku', 22], [6, 'usiku', 0], [8, 'usiku', 2]] as const)('saa %d %s is %d:00', (h, p, w) => expect(swahiliHour(h, p)).toBe(w));
  it('reads days, half hours and clocks', () => {
    expect([dayOffset('kesho', now), dayOffset('kesho kutwa', now), dayOffset('jana', now), dayOffset('Jumamosi', now), dayOffset('sasa', now)]).toEqual([1, 2, -1, 4, null]);
    expect(parseTimeOfDay('saa tatu na nusu asubuhi')).toEqual({ hour: 9, minute: 30 });
    expect(parseTimeOfDay('saa nne')).toEqual({ hour: 10, minute: 0 });
    expect(parseTimeOfDay('3pm')).toEqual({ hour: 15, minute: 0 });
  });
});
describe('quantities and packs (7.13)', () => {
  it.each([
    ['kreti mbili za embe', { product: 'Mango', pack: 'crate', qty: 2 }], ['mkungu mmoja wa ndizi', { product: 'Banana', pack: 'bunch', qty: 1 }], ['nusu kilo ya zabibu', { product: 'Grapes', unit: 'weight', grams: 500 }],
    ['kilo moja na nusu ya zabibu', { product: 'Grapes', grams: 1500 }], ['robo kilo ya zabibu', { product: 'Grapes', grams: 250 }], ['half a kilo of grapes', { product: 'Grapes', grams: 500 }], ['2 kilos of oranges', { product: 'Orange', grams: 2000 }],
    ['three heaps of mangoes', { product: 'Mango', unit: 'heap', qty: 3 }], ['five avocados', { product: 'Avocado', qty: 5 }], ['fungu mbili za hamsini za embe', { product: 'Mango', unit: 'heap', qty: 2, each_kes: 50 }], ['grapes for 100', { product: 'Grapes', money: 100 }],
  ])('%s', (s, want) => expect(parseItems(s)[0]).toMatchObject(want));
  it('reads two items', () => expect(parseItems('fungu tatu za embe na parachichi tano')).toMatchObject([{ product: 'Mango', unit: 'heap', qty: 3 }, { product: 'Avocado', qty: 5 }]));
});

describe('the 25 utterances (9.4), as tool calls', () => {
  it.each<[string, string, Record<string, unknown>]>([
    ['Nimeuza fungu tatu za embe cash', 'record_sale', { items: [{ product: 'Mango', unit: 'heap', qty: 3 }], method: 'cash' }],
    ['Parachichi tano, M-Pesa', 'record_sale', { items: [{ product: 'Avocado', qty: 5 }], method: 'mpesa' }],
    ['Nusu kilo ya zabibu', 'record_sale', { items: [{ product: 'Grapes', grams: 500 }] }],
    ['Uza zabibu ya mia moja', 'record_sale', { items: [{ product: 'Grapes', money: 100 }] }],
    ['Leo tumeuza pesa ngapi?', 'get_today', {}],
    ['Nimenunua kreti mbili za embe kwa elfu tatu, usafiri mia mbili', 'record_purchase', { lines: [{ product: 'Mango', packs: 2, pack: 'crate', cost_kes: 3000 }], transport_kes: 200, method: 'cash' }],
    ['Kreti ina embe sabini na tano', 'count_received', { product: 'Mango', counted: 75 }],
    ['Embe sita zimeoza', 'record_spoilage', { product: 'Mango', qty: 6 }],
    ['Nini kiuzwe leo?', 'get_sell_today', {}],
    ['Punguza bei ya ndizi za jana ziwe mbili kwa ishirini', 'mark_down', { product: 'Banana', qty: 2, price_kes: 20, from_day: '2026-11-23' }],
    ['Tumetengeneza vikombe ishirini vya saladi', 'make_cups', { item: 'salad', count: 20 }],
    ['Kesho ninunue nini?', 'buying_plan', { date: '2026-11-25' }],
    ['Tunda gani linaleta faida zaidi wiki hii?', 'get_margins', { period: 'week' }],
    ['Andika oda ya sahani kumi za matunda kwa ofisi ya Mama Achieng kesho saa nne', 'create_order', { customer: 'Mama Achieng', items: [{ product: 'platter', unit: 'platter', qty: 10 }], date: '2026-11-25', time: '10:00' }],
    ['Nani hajalipa oda?', 'list_orders', { unpaid: true }],
    ['Mama Achieng amelipa elfu moja kwa M-Pesa', 'record_payment', { customer: 'Mama Achieng', amount_kes: 1000, method: 'mpesa' }],
    ['Andika deni ya Baba Kevin fungu mbili za machungwa', 'add_debt', { customer: 'Baba Kevin', items: [{ product: 'Orange', unit: 'heap', qty: 2 }] }],
    ['Nani ananidai zaidi ya mia tano?', 'list_debtors', { min_kes: 500 }],
    ['Nadaiwa na Wakulima pesa ngapi?', 'supplier_balance', { supplier: 'Wakulima' }],
    ['Matumizi: ushuru wa soko hamsini', 'record_expense', { category: 'market_fee', amount_kes: 50 }],
    ['Funga siku', 'start_close', {}],
    ['Upotevu wa wiki hii?', 'get_spoilage', { period: 'week' }],
    ['Muhuri wa mizani unaisha lini?', 'compliance_status', { kind: 'scale_stamp' }],
    ['Weka bei ya fungu ya embe sitini', 'set_price', { item: 'Mango', unit: 'heap', price_kes: 60 }],
    ['How much did we sell yesterday?', 'get_summary', { period: 'yesterday' }],
    ['Which fruit spoils the most?', 'get_spoilage', {}],
  ])('%s', (s, tool, args) => { const c = call(s); expect(c.tool).toBe(tool); expect(c.args).toMatchObject(args); });
  it('knows who bought: the stall, or a customer', () => {
    expect(call('Mama Achieng bought 3 mangoes')).toMatchObject({ tool: 'record_sale', args: { customer: 'Mama Achieng', items: [{ product: 'Mango', qty: 3 }], method: 'cash' } });
    expect(call('Baba Kevin bought 2 heaps of mangoes on credit')).toMatchObject({ tool: 'add_debt', args: { customer: 'Baba Kevin', items: [{ product: 'Mango', qty: 2 }] } });
    expect(call('Baba Kevin took 2 heaps of mangoes on credit')).toMatchObject({ tool: 'add_debt', args: { customer: 'Baba Kevin' } });
    expect(call('Mama Achieng amechukua embe tatu kwa deni')).toMatchObject({ tool: 'add_debt', args: { customer: 'Mama Achieng', items: [{ product: 'Mango', qty: 3 }] } });
    for (const s of ['I bought 3 mangoes for 90', 'Today we bought 3 mangoes for 90', 'Asha bought 2 crates of mangoes for 3000', 'Bought 8 watermelons for 1440', 'Nimenunua embe tatu kwa tisini']) expect(call(s).tool, s).toBe('record_purchase');
  });
  it('understands the same in English', () => {
    expect(call('I sold 3 heaps of mangoes')).toMatchObject({ tool: 'record_sale', args: { items: [{ product: 'Mango', unit: 'heap', qty: 3 }], method: 'cash' } });
    expect(call('We bought 2 crates of mangoes for 3000, transport 200')).toMatchObject({ tool: 'record_purchase', args: { lines: [{ product: 'Mango', packs: 2, cost_kes: 3000 }], transport_kes: 200 } });
    expect(call('What should I buy tomorrow?').tool).toBe('buying_plan');
    expect(call('Six mangoes went bad')).toMatchObject({ tool: 'record_spoilage', args: { product: 'Mango', qty: 6 } });
    expect(call('Mama Achieng paid 1000 by M-Pesa')).toMatchObject({ tool: 'record_payment', args: { customer: 'Mama Achieng', amount_kes: 1000, method: 'mpesa' } });
    expect(call('Close the day').tool).toBe('start_close');
    expect(call('Who owes me more than 500?')).toMatchObject({ tool: 'list_debtors', args: { min_kes: 500 } });
    expect(call('Order TM-1042K packed')).toMatchObject({ tool: 'update_order', args: { code: 'TM-1042K', status: 'packed' } });
    expect(call('Order TM-1042 delivered and paid cash')).toMatchObject({ tool: 'update_order', args: { code: 'TM-1042', status: 'delivered', paid: true, method: 'cash' } });
  });
});
describe('M-Pesa SMS', () => {
  it('reads a till message in Nairobi time', () => {
    const r = parseMpesaSms('TKO7ABCD12 Confirmed. on 24/11/26 at 10:05 AM Ksh350.00 received from JOHN DOE 0712345678. New Account balance is Ksh1,250.00.');
    expect(r).toMatchObject({ ok: true, value: { code: 'TKO7ABCD12', amount: 350, payerPhone: '0712345678', payerName: 'John Doe', txTime: '2026-11-24T07:05:00.000Z' } });
  });
  it('refuses money that went out', () => expect(parseMpesaSms('TKO7ABCD12 Confirmed. Ksh350.00 sent to JANE on 24/11/26 at 10:05 AM.')).toEqual({ ok: false, reason: 'not_incoming' }));
});
