// The public order page /o/<slug> (section 8 item 16): what a visitor may see, and how an order from there is written.
// The same code runs on the phone (no server yet) and in the Netlify function.
import { DEFAULT_SETTINGS, lineText } from './catalogue';
import { createOrder, saveCustomer, WriteError, type Actor } from './engine';
import { addDays, businessDay, normalizePhone, phoneKey } from './money';
import { windowsLeft, type Window } from './swtime';
import { biz, type BrandKey, type FruitData, type ID, type ItemKind, type Order, type PriceItem } from './types';

export interface ShopItem { id: ID; name_en: string; name_sw: string; key: string | null; kind: ItemKind; qty: number; price_kes: number }
export interface Shop { slug: string; name: string; brand_key: BrandKey; phone: string; place: string; hours: { open: string; close: string }; zones: Record<string, number>; items: ShopItem[]; mpesa_now: boolean }
const KIND_ORDER: ItemKind[] = ['piece', 'heap', 'weight', 'crate', 'cup', 'juice', 'platter'];
/** What is on sale, in the owner's order of fruit, the small sizes first. */
export function priceList(d: FruitData): PriceItem[] {
  const p = new Map(d.products.map((x) => [x.id, x]));
  const at = (i: PriceItem) => (p.get(i.product_id ?? '')?.sort ?? 999) * 1e6 + KIND_ORDER.indexOf(i.kind) * 1e5 + Math.min(i.qty, 9e4);
  return d.price_items.filter((i) => i.active && i.price_kes > 0 && p.get(i.product_id ?? '')?.active !== false).sort((a, b) => at(a) - at(b) || a.label.localeCompare(b.label));
}
export function shopInfo(d: FruitData, mpesa_now = false): Shop {
  const b = biz(d);
  const items = priceList(d).flatMap((i): ShopItem[] => {
    const p = d.products.find((x) => x.id === i.product_id);
    return p && !p.active ? [] : [{ id: i.id, name_en: p?.name_en ?? i.label, name_sw: p?.name_sw ?? i.label, key: p?.key ?? null, kind: i.kind, qty: i.qty, price_kes: i.price_kes }];
  });
  return { slug: b.slug, name: b.name, brand_key: b.brand_key, phone: b.phone, place: [b.market_name, b.stall_no].filter(Boolean).join(', '), hours: b.opening_hours, zones: { ...DEFAULT_SETTINGS.zone_fees, ...b.settings.zone_fees }, items, mpesa_now };
}
export interface PublicOrder { name: string; phone: string; items: Array<{ id: ID; qty: number }>; day: string; window: string; pickup: boolean; zone?: string; landmark?: string; pin?: string; note?: string }
const text = (s: unknown, n: number) => String(s ?? '').replace(/[\p{Cc}<>]/gu, ' ').trim().slice(0, n);
export function placeOrder(d0: FruitData, i: PublicOrder, now = new Date()): { data: FruitData; order: Order } {
  const a: Actor = { id: null, role: 'owner', kind: 'system', now: now.toISOString() };
  const phone = normalizePhone(text(i.phone, 20));
  if (!phone) throw new WriteError('bad_phone', 'Write a Kenyan phone number, like 0712 345 678.', 'Andika nambari ya simu ya Kenya, kama 0712 345 678.');
  const name = text(i.name, 60);
  if (name.length < 2) throw new WriteError('need_name', 'Write your name.', 'Andika jina lako.');
  const items = (Array.isArray(i.items) ? i.items : []).filter((x) => x && Number.isInteger(x.qty) && x.qty > 0 && x.qty <= 200).slice(0, 20);
  const shown = new Set(shopInfo(d0).items.map((x) => x.id));
  if (!items.length || !items.every((x) => shown.has(x.id))) throw new WriteError('empty', 'Choose what you want first.', 'Chagua unachotaka kwanza.');
  const today = businessDay(now, biz(d0).business_day_start);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.day) || i.day < today || i.day > addDays(today, 30)) throw new WriteError('bad_date', 'Choose a day in the next 30 days.', 'Chagua siku ndani ya siku 30 zijazo.');
  if (/^(asubuhi|mchana|jioni)$/.test(i.window) && !windowsLeft(i.day, now).includes(i.window as Window)) throw new WriteError('bad_time', 'That part of the day is already over. Choose a later time.', 'Muda huo umepita. Chagua muda wa baadaye.');
  const window = /^(asubuhi|mchana|jioni|([01]\d|2[0-3]):[0-5]\d)$/.test(i.window) ? i.window : 'asubuhi';
  const zones = biz(d0).settings.zone_fees;
  const zone = i.zone && Object.prototype.hasOwnProperty.call(zones, i.zone) ? i.zone : '';
  const pin = /^-?\d{1,2}\.\d{3,7},-?\d{1,3}\.\d{3,7}$/.test(i.pin ?? '') ? (i.pin as string) : '';
  if (!i.pickup && !zone && Object.keys(zones).length) throw new WriteError('need_zone', 'Choose how far you are.', 'Chagua uko umbali gani.');
  let d = d0;
  // A visitor never learns or changes what the stall knows about a phone number.
  let id = d.customers.find((c) => phoneKey(c.phone) === phoneKey(phone))?.id;
  if (!id) { const r = saveCustomer(d, a, { name, phone, landmark: text(i.landmark, 120), zone }); d = r.data; id = r.id; }
  return createOrder(d, a, {
    customer_id: id, items: items.map((x) => ({ price_item_id: x.id, qty: x.qty })), scheduled_for: i.day, window, pickup: !!i.pickup, fee_kes: zones[zone] ?? 0,
    landmark: text(i.landmark, 120), address_text: [zone, pin].filter(Boolean).join(' '), placed_via: 'order_page', note: text(i.note, 200) || undefined,
  });
}
/** What the person who ordered may see with their code and phone, in both languages. */
export const orderView = (d: FruitData, o: Order) => ({ code: o.code, status: o.status, payment_status: o.payment_status, total_kes: o.total_kes, scheduled_for: o.scheduled_for, window: o.window, items: o.items.map((x) => ({ label: x.label, qty: x.qty, en: lineText(d, x, 'en'), sw: lineText(d, x, 'sw') })) });
export type OrderView = ReturnType<typeof orderView>;
