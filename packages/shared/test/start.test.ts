import { describe, expect, it } from 'vitest';
import { startBook, slugify, onHand, recordPurchase, recordSale, makeCups, type Actor } from '../src';

describe('the first book', () => {
  it('has the fruit, prices, recipe and licences asked for, no made-up record, and sells straight away', () => {
    const now = new Date('2026-11-24T07:00:00.000Z');
    let d = startBook({ business: { name: 'Mama Taa Fruits' }, owner: { name: 'Taa', phone: '0712345678' }, fruits: [{ key: 'mango', prices: [{ kind: 'piece', qty: 1, price_kes: 30 }, { kind: 'heap', qty: 4, price_kes: 100 }] }, { key: 'grapes', prices: [{ kind: 'weight', qty: 1000, price_kes: 600 }] }], cups: [{ name_en: 'Fruit salad cup', name_sw: 'Saladi', kind: 'cut', price_kes: 80, recipe: { mango: 0.5, banana: 1 } }] }, now);
    expect(d.businesses[0]).toMatchObject({ slug: 'mama-taa-fruits', phone: '254712345678' });
    expect(d.price_items.map((i) => i.label)).toEqual(['Mango', 'Mango heap of 4', 'Grapes per kilo', 'Fruit salad cup']);
    expect(d.recipes[0]!.lines).toHaveLength(1);
    expect([d.sales, d.customers, d.batches].map((x) => x.length)).toEqual([0, 0, 0]);
    expect(d.compliance_items.every((c) => c.last_done_on === null && c.next_due_on === '2026-12-08')).toBe(true);
    const a: Actor = { id: d.staff[0]!.id, role: 'owner', kind: 'staff', now: now.toISOString() };
    d = recordPurchase(d, a, { method: 'cash', lines: [{ product_id: d.products[0]!.id, packs: 1, pack: 'crate', qty: 80, cost_kes: 1600 }] }).data;
    d = makeCups(d, a, d.price_items[3]!.id, 4).data;
    d = recordSale(d, a, { method: 'cash', items: [{ price_item_id: d.price_items[1]!.id, qty: 2 }] }).data;
    expect(onHand(d, d.batches[0]!)).toBe(70);
  });
  it('makes a web address from any name', () => { expect(slugify("Mama Achieng's Matunda!")).toBe('mama-achieng-s-matunda'); expect(slugify('***')).toBe('stall'); });
});
