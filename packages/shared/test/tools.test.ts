import { beforeAll, describe, expect, it } from 'vitest';
import { makeDemo } from '../src/demo';
import { brief } from '../src/briefs';
import { diff, MemoryServer, mergeRows } from '../src/sync';
import { alerts } from '../src/alerts';
import { report, exportAll } from '../src/reports';
import { parseIntent } from '../src/intent';
import { runTool, vocabOf, type ToolCtx } from '../src/tools';
import { productOnHand, onHand } from '../src/stock';
import { recordSale } from '../src/engine';
import { emptyData, type FruitData } from '../src/types';
import { addDays, businessDay } from '../src/money';
import { debtors } from '../src/ledger';

const now = new Date('2026-11-24T10:00:00.000Z'); // Tuesday 13:00
let d: FruitData;
beforeAll(() => { d = makeDemo(now); }, 60_000);
const ctx = (role: 'owner' | 'seller' = 'owner', x: Partial<ToolCtx> = {}): ToolCtx => ({ actor: { id: d.staff.find((s) => s.role === role)!.id, role, kind: 'assistant' }, lang: 'en', now, ...x });
const say = (s: string, c = ctx()) => { const p = parseIntent(s, { now, vocab: vocabOf(d) }); return runTool(d, p.call.tool, p.call.args, c); };

describe('the demo month', () => {
  it('has everything Appendix A asks for, and no stock below zero', () => {
    expect(d.products.filter((p) => p.kind === 'fruit')).toHaveLength(12);
    expect(d.orders).toHaveLength(40);
    expect(d.customers).toHaveLength(25);
    expect(debtors(d.customers, d.credit_ledger, '2026-11-24').length).toBeGreaterThanOrEqual(10);
    expect(new Set(debtors(d.customers, d.credit_ledger, '2026-11-24').map((x) => x.bucket)).size).toBe(3);
    expect(d.mpesa_txns.filter((t) => t.status === 'unmatched').length).toBeGreaterThanOrEqual(3);
    expect(d.mpesa_txns.filter((t) => t.status === 'suspicious')).toHaveLength(1);
    expect(d.batches.every((b) => onHand(d, b) >= 0)).toBe(true);
    const r = report(d, '2026-10-26', '2026-11-24');
    expect(r.revenue).toBe(r.cash + r.mpesa + r.credit);
    expect(r.profit).toBeGreaterThan(0);
    expect(r.spoiled_kes).toBeGreaterThan(0);
    const titles = alerts(d, now, 'en').map((a) => a.title);
    expect(titles.some((t) => t === '9 avocados missing')).toBe(true);
    expect(titles.some((t) => t.startsWith('Scale stamp is 6 days late'))).toBe(true);
  });
  it('writes the three briefs in both languages', () => {
    for (const k of ['dawn', 'midday', 'evening'] as const) for (const l of ['en', 'sw'] as const) expect(brief(d, k, now, l).join(' ').length).toBeGreaterThan(40);
  });
  it('exports every table', () => expect(exportAll(d).map((x) => x.name)).toContain('sales.csv'));
});

describe('the utterances run against the book', () => {
  it('sells, spoils, buys and pays', () => {
    const s = say('Nimeuza fungu tatu za embe cash');
    expect(s).toMatchObject({ ok: true, sticker: 'sold' });
    expect(s.text).toBe('Recorded: 3 × Mango heap of 4, KSh 300, cash.');
    expect(say('Nusu kilo ya zabibu').json).toMatchObject({ total_kes: 300 });
    expect(say('Uza zabibu ya mia moja').json).toMatchObject({ total_kes: 100 });
    expect(say('Nimenunua kreti mbili za embe kwa elfu tatu, usafiri mia mbili').json).toMatchObject({ estimated: true });
    expect(say('Tumetengeneza vikombe ishirini vya saladi').ok).toBe(true);
    expect(say('Mama Achieng amelipa elfu moja kwa M-Pesa')).toMatchObject({ ok: true, sticker: 'paid' });
    expect(say('Matumizi: ushuru wa soko hamsini').ok).toBe(true);
    const mango = d.products.find((p) => p.key === 'mango')!;
    const have = productOnHand(d, mango.id);
    const r = say('Embe sita zimeoza');
    expect(r.ok).toBe(true);
    expect(productOnHand(r.data, mango.id)).toBe(have - 6);
  });
  it('asks which heap when there are two, and confirms money, prices and markdowns below cost', () => {
    expect(say('Andika deni ya Baba Kevin fungu mbili za machungwa')).toMatchObject({ ok: false, ask: true });
    expect(say('Weka bei ya fungu ya embe sitini').confirm).toContain('KSh 60');
    expect(say('Weka bei ya fungu ya embe sitini', ctx('owner', { confirmed: true })).data.price_items.find((i) => i.label === 'Mango heap of 4')!.price_kes).toBe(60);
    expect(say('Nimenunua kreti tano za embe kwa elfu kumi').confirm).toBeTruthy();
    const b = say('Punguza bei ya ndizi za jana ziwe tano kwa ishirini');
    expect(b.confirm).toContain('below cost');
  });
  it('answers questions with a card and orders an office platter', () => {
    for (const q of ['Leo tumeuza pesa ngapi?', 'Kesho ninunue nini?', 'Tunda gani linaleta faida zaidi wiki hii?', 'Nani hajalipa oda?', 'Nani ananidai zaidi ya mia tano?', 'Upotevu wa wiki hii?', 'How much did we sell yesterday?']) expect(say(q), q).toMatchObject({ ok: true, card: expect.anything() });
    expect(say('Nadaiwa na Wakulima pesa ngapi?').text).toMatch(/You owe Wakulima Demo Traders KSh/);
    expect(say('Muhuri wa mizani unaisha lini?').text).toBe('Scale stamp: 6 days late.');
    const o = say('Andika oda ya sahani kumi za matunda kwa ofisi ya Mama Achieng kesho saa nne');
    expect(o.data.orders.at(-1)).toMatchObject({ scheduled_for: '2026-11-25', window: '10:00', total_kes: 6500 });
  });
  it('keeps costs and profit from a seller', () => {
    expect(say('Tunda gani linaleta faida zaidi wiki hii?', ctx('seller'))).toMatchObject({ ok: false, text: 'Only the owner can see that.' });
    const plan = say('Kesho ninunue nini?', ctx('seller'));
    expect(JSON.stringify(plan.json) + plan.text).not.toMatch(/KSh|cost/);
    expect(JSON.stringify(say('Leo tumeuza pesa ngapi?', ctx('seller')))).not.toMatch(/profit|Profit/);
  });
  it('answers bad input without throwing', () => {
    expect(runTool(d, 'record_sale', { items: [] }, ctx())).toMatchObject({ ok: false, ask: true });
    expect(runTool(d, 'constructor', {}, ctx()).ok).toBe(false);
    expect(runTool(d, 'record_payment', { customer: 'Nobody Here', amount_kes: 10 }, ctx())).toMatchObject({ ok: false, ask: true });
  });
});

describe('sync', () => {
  it('sends 20 offline sales once each, even when the batch is sent twice, and a second phone sees the same stock', () => {
    const server = new MemoryServer();
    server.push(diff(emptyData(), d, now.toISOString()));
    let phone = d;
    const heap = d.price_items.find((i) => i.label === 'Banana heap of 6')!;
    const ops = [];
    for (let k = 0; k < 20; k++) {
      const next = recordSale(phone, { ...ctx('seller').actor, now: new Date(now.getTime() + k * 1000).toISOString() }, { method: 'cash', items: [{ price_item_id: heap.id }] }).data;
      ops.push(...diff(phone, next, now.toISOString()));
      phone = next;
    }
    server.push(ops); server.push(ops);
    const second = mergeRows(emptyData(), server.pull(0).rows);
    expect(second.sales).toHaveLength(d.sales.length + 20);
    expect(productOnHand(second, heap.product_id!)).toBe(productOnHand(phone, heap.product_id!));
    const day = businessDay(now);
    expect(report(second, addDays(day, -3), day).revenue).toBe(report(phone, addDays(day, -3), day).revenue);
  });
  it('keeps the newest change of a row, whatever order the phones send it in', () => {
    const server = new MemoryServer();
    const base = { ...emptyData(), products: [{ ...d.products[0]!, name_en: 'A' }] };
    const a = { ...base, products: [{ ...base.products[0]!, name_en: 'Newer' }] };
    const b = { ...base, products: [{ ...base.products[0]!, name_en: 'Older' }] };
    server.push(diff(base, a, '2026-11-24T10:00:02.000Z'));
    server.push(diff(base, b, '2026-11-24T10:00:01.000Z'));
    expect(server.data.products[0]!.name_en).toBe('Newer');
  });
});
