// The first book of a business (section 8 item 18): what onboarding asked, turned into rows. Never any made-up record.
import { CATALOGUE, DEFAULT_SETTINGS } from './catalogue';
import { DEFAULT_INTERVALS } from './compliance';
import { add, savePriceItem, saveProduct, saveRecipe, saveStaff, type Actor } from './engine';
import { addDays, businessDay, normalizePhone, uid } from './money';
import { emptyData, type Business, type ComplianceKind, type FruitData, type ItemKind } from './types';

export interface StartPrice { kind: ItemKind; qty: number; price_kes: number }
export interface StartInput {
  business: Partial<Business> & Pick<Business, 'name'>;
  owner: { id?: string; name: string; phone: string };
  fruits: Array<{ key: string; prices: StartPrice[] }>;
  /** Cups and juice: the recipe is units of each fruit in one cup (a third of a mango = 0.33). */
  cups: Array<{ name_en: string; name_sw: string; kind: 'cut' | 'juice'; price_kes: number; recipe: Record<string, number> }>;
}
export const slugify = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'stall';
export function itemLabel(name: string, kind: ItemKind, qty: number): string {
  if (kind === 'heap') return `${name} heap of ${qty}`;
  if (kind === 'weight') return qty === 1000 ? `${name} per kilo` : `${name} per ${qty} g`;
  if (kind === 'crate') return `${name} crate`;
  return name;
}
export function startBook(i: StartInput, now = new Date()): FruitData {
  const created_at = now.toISOString();
  const today = businessDay(now);
  let d = add(emptyData(), 'businesses', {
    slug: slugify(i.business.name), brand_key: 'custom', owner_name: i.owner.name, phone: normalizePhone(i.owner.phone) ?? '', location_text: '', market_name: '', stall_no: '', lat: null, lng: null,
    mpesa_mode: 'none', till_number: '', store_number: '', paybill: '', pochi_phone: '', opening_hours: { open: '06:00', close: '20:00' }, business_day_start: '04:30', settings: DEFAULT_SETTINGS,
    plan: 'biashara', plan_rhythm: 'monthly', plan_state: 'active', ...i.business, id: i.business.id ?? uid(), created_at,
  });
  const boot: Actor = { id: null, role: 'owner', kind: 'system', now: created_at };
  const o = saveStaff(d, boot, { ...(i.owner.id ? { id: i.owner.id } : {}), name: i.owner.name.trim(), phone: normalizePhone(i.owner.phone) ?? '', role: 'owner' });
  d = o.data;
  const a: Actor = { ...boot, id: o.id, kind: 'staff' };
  const ids = new Map<string, string>();
  for (const f of i.fruits) {
    const c = CATALOGUE.find((x) => x.key === f.key);
    if (!c) continue;
    const { words: _w, sells: _s, ...row } = c;
    const p = saveProduct(d, a, row);
    d = p.data;
    ids.set(f.key, p.id);
    for (const x of f.prices) if (x.price_kes > 0) d = savePriceItem(d, a, { product_id: p.id, label: itemLabel(c.name_en, x.kind, x.qty), qty: x.qty, price_kes: x.price_kes, kind: x.kind }).data;
  }
  for (const c of i.cups) {
    if (!(c.price_kes > 0)) continue;
    const p = saveProduct(d, a, { name_en: c.name_en, name_sw: c.name_sw, kind: c.kind, life_days: 0, ripen_days_min: 0, ripen_days_max: 0 });
    const it = savePriceItem(p.data, a, { product_id: p.id, label: c.name_en, qty: 1, price_kes: c.price_kes, kind: c.kind === 'juice' ? 'juice' : 'cup' });
    d = saveRecipe(it.data, a, it.id, Object.entries(c.recipe).flatMap(([k, qty]) => (ids.has(k) && qty > 0 ? [{ product_id: ids.get(k) as string, qty }] : [])));
  }
  // The licences start "due in two weeks", so the owner is asked for the real dates and none is claimed as done.
  const kinds: ComplianceKind[] = ['scale_stamp', 'business_permit', 'market_licence', 'price_board', ...(i.cups.some((c) => c.price_kes > 0) ? ['food_certificate' as const] : [])];
  return add(d, 'compliance_items', ...kinds.map((kind) => ({
    id: uid(), kind, subject_type: kind === 'food_certificate' ? ('staff' as const) : null, subject_id: kind === 'food_certificate' ? o.id : null, interval_days: DEFAULT_INTERVALS[kind], last_done_on: null, next_due_on: addDays(today, 14), note: null, created_at,
  })));
}
