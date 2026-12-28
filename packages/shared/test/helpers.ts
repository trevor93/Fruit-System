import * as E from '../src/engine';
import type { Actor } from '../src/engine';
import { DEFAULT_SETTINGS } from '../src/catalogue';
import { onHand } from '../src/stock';
import { emptyData, type FruitData, type ItemKind } from '../src/types';

export const NOW = '2026-11-24T07:00:00.000Z'; // Tuesday 10:00 in Nairobi
export const owner = (now = NOW): Actor => ({ id: 'own', role: 'owner', kind: 'staff', now });
export const seller = (now = NOW): Actor => ({ id: 'sel', role: 'seller', kind: 'staff', now });
export const rider = (now = NOW): Actor => ({ id: 'rid', role: 'delivery', kind: 'staff', now });

/** A small stall: mango (piece 30, heap of 4 at 100), grapes (600 a kilo), apple by the kilo, a salad cup. */
export function stall() {
  let d: FruitData = E.add(emptyData(), 'businesses', {
    id: 'biz', slug: 's', brand_key: 'custom', name: 'Test Stall', owner_name: 'O', phone: '', location_text: '', market_name: '', stall_no: '', lat: null, lng: null, mpesa_mode: 'till', till_number: '123456', store_number: '', paybill: '', pochi_phone: '',
    opening_hours: { open: '06:00', close: '20:00' }, business_day_start: '04:30', settings: DEFAULT_SETTINGS, plan: 'biashara', plan_rhythm: 'monthly', plan_state: 'active', created_at: NOW,
  });
  const product = (key: string, name_en: string, name_sw: string, x = {}) => { const r = E.saveProduct(d, owner(), { key, name_en, name_sw, life_days: 6, ripen_days_min: 1, ripen_days_max: 4, pieces_per_crate_hint: 80, ...x }); d = r.data; return r.id; };
  const item = (product_id: string, label: string, qty: number, price_kes: number, kind: ItemKind) => { const r = E.savePriceItem(d, owner(), { product_id, label, qty, price_kes, kind }); d = r.data; return r.id; };
  const mango = product('mango', 'Mango', 'Embe');
  const grapes = product('grapes', 'Grapes', 'Zabibu', { stock_unit: 'gram', life_days: 5 });
  const apple = product('apple', 'Apple', 'Tufaha', { grams_per_piece_hint: 150, life_days: 14 });
  const salad = product(null as unknown as string, 'Fruit salad cup', 'Kikombe cha saladi', { kind: 'cut', life_days: 0, ripen_days_min: 0, ripen_days_max: 0 });
  const ids = { mango, grapes, apple, salad, piece: item(mango, 'Mango', 1, 30, 'piece'), heap: item(mango, 'Mango heap of 4', 4, 100, 'heap'), kilo: item(grapes, 'Grapes per kilo', 1000, 600, 'weight'), appleKilo: item(apple, 'Apple per kilo', 1000, 280, 'weight'), cup: item(salad, 'Fruit salad cup', 1, 80, 'cup') };
  d = E.saveRecipe(d, owner(), ids.cup, [{ product_id: mango, qty: 0.5 }]);
  const cu = E.saveCustomer(d, owner(), { name: 'Mama Achieng', phone: '0712345678', credit_limit_kes: 1000 });
  const su = E.saveSupplier(cu.data, owner(), { name: 'Wakulima Traders' });
  return { d: su.data, ids: { ...ids, customer: cu.id, supplier: su.id } };
}
export const at = (day: string, time: string) => new Date(`${day}T${time}:00+03:00`).toISOString();
/** The sample book with one known batch of a fruit, so a test does not hang on what the sample happened to sell. */
export function onlyBatch(d: FruitData, key: string, qty: number, cost_kes: number, when: string): FruitData {
  const id = d.products.find((p) => p.key === key)!.id;
  const n = { ...d, batches: d.batches.map((b) => (b.product_id === id ? { ...b, qty_in: b.qty_in - onHand(d, b) } : b)) };
  return E.recordPurchase(n, owner(when), { method: 'cash', lines: [{ product_id: id, packs: 1, pack: 'crate', qty, cost_kes, ripeness: 'ripe' }] }).data;
}
