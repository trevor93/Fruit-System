import { describe, expect, it } from 'vitest';
import * as E from '../src/engine';
import { makeDemo } from '../src/demo';
import { productOnHand } from '../src/stock';
import { diff, mergeRows } from '../src/sync';
import { startBook } from '../src/start';
import { TABLES, emptyData, type FruitData } from '../src/types';
import { at, NOW, owner, seller, stall } from './helpers';

const code = (f: () => unknown) => { try { f(); } catch (e) { return (e as E.WriteError).code; } return 'ok'; };
/** What a phone has after the app is closed and opened again: one row for each table and id. */
const reopened = (d: FruitData): FruitData => mergeRows(emptyData(), diff(emptyData(), d, NOW));

describe('closing and opening the app', () => {
  it('keeps every row of the sample book and of a new one, the recipes too', () => {
    const fresh = startBook({ business: { name: 'Mama Taa' }, owner: { name: 'Taa', phone: '0712345678' }, fruits: [{ key: 'mango', prices: [] }, { key: 'passion', prices: [] }], cups: [
      { name_en: 'Mango juice', name_sw: 'Juisi ya embe', kind: 'juice', price_kes: 70, recipe: { mango: 1.5 } }, { name_en: 'Passion juice', name_sw: 'Juisi ya pasheni', kind: 'juice', price_kes: 70, recipe: { passion: 5 } },
    ] }, new Date(NOW));
    for (const d of [makeDemo(new Date(NOW)), fresh]) {
      const back = reopened(d);
      for (const t of TABLES) expect([t, back[t].length]).toEqual([t, d[t].length]);
      for (const t of TABLES) expect((d[t] as Array<{ id?: string }>).every((r) => r.id)).toBe(true);
    }
    expect(reopened(fresh).recipes).toHaveLength(2);
  });
});

describe('cups cut from one big fruit', () => {
  /** Ten watermelons at KSh 100, and a cup that takes a tenth of one. */
  const cups = () => {
    const { d, ids } = stall();
    const p = E.saveProduct(d, owner(), { name_en: 'Watermelon', name_sw: 'Tikiti maji' });
    const c = E.saveProduct(p.data, owner(), { name_en: 'Watermelon cup', name_sw: 'Kikombe cha tikiti', kind: 'cut', life_days: 0 });
    const i = E.savePriceItem(c.data, owner(), { product_id: c.id, label: 'Watermelon cup', price_kes: 40, kind: 'cup' });
    const n = E.saveRecipe(i.data, owner(), i.id, [{ product_id: p.id, qty: 0.1 }]);
    return { d: E.recordPurchase(n, owner(), { method: 'cash', lines: [{ product_id: p.id, packs: 1, pack: 'crate', qty: 10, cost_kes: 1000 }] }).data, ids, melon: p.id, cup: c.id, item: i.id };
  };
  const sell = (d: FruitData, item: string, when: string) => E.recordSale(d, seller(when), { method: 'cash', items: [{ price_item_id: item, qty: 1 }] }).data;

  it('takes one watermelon for ten cups sold one by one, not ten', () => {
    const x = cups();
    let d = x.d;
    const left: number[] = [];
    for (let i = 0; i < 11; i++) { d = sell(d, x.item, at('2026-11-24', `11:${10 + i}`)); left.push(productOnHand(d, x.melon)); }
    expect(left).toEqual([9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 8]);
    // Each cup costs its tenth: KSh 10.
    expect(d.batches.filter((b) => b.product_id === x.cup).every((b) => b.unit_cost_kes_milli === 10_000)).toBe(true);
    // Yesterday's cut fruit is not today's.
    expect(productOnHand(sell(d, x.item, at('2026-11-25', '09:00')), x.melon)).toBe(7);
  });
  it('gives the fruit back with an undo, and the next cup takes it again', () => {
    const x = cups();
    const one = E.makeCups(x.d, owner(), x.item, 3).data;
    expect(productOnHand(one, x.melon)).toBe(9);
    const back = E.undoLast(one, owner(at('2026-11-24', '10:05'))).data;
    expect([productOnHand(back, x.melon), productOnHand(back, x.cup)]).toEqual([10, 0]);
    expect(productOnHand(E.makeCups(back, owner(), x.item, 3).data, x.melon)).toBe(9);
  });
  it('takes back cups cut from a watermelon that was already open, and nothing else', () => {
    const x = cups();
    const sold = sell(E.makeCups(x.d, owner(), x.item, 3).data, x.ids.piece, at('2026-11-24', '10:20'));
    const more = E.makeCups(sold, owner(at('2026-11-24', '10:30')), x.item, 2).data;
    expect([productOnHand(more, x.melon), productOnHand(more, x.cup)]).toEqual([9, 5]);
    const back = E.undoLast(more, owner(at('2026-11-24', '10:31')));
    expect(back.what[0]).toMatch(/made$/);
    expect([productOnHand(back.data, x.melon), productOnHand(back.data, x.cup)]).toEqual([9, 3]);
  });
  it('makes nothing from an empty recipe', () => {
    const x = cups();
    expect(code(() => E.makeCups(E.saveRecipe(x.d, owner(), x.item, []), owner(), x.item, 5))).toBe('no_recipe');
  });
});
