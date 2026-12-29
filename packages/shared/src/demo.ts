// Appendix A: the FruitPhil with invented people, sales and prices, 45 days made with the engine itself. Only a build with VITE_DEMO=1 and the
// tests use it (DECISIONS D13); the client's site is built without it.
import { CATALOGUE, DEFAULT_SETTINGS } from './catalogue';
import * as E from './engine';
import type { Actor } from './engine';
import { mockCode } from './mpesa';
import { addDays, at, businessDay, weekday } from './money';
import { onHand, openBatches, productOnHand } from './stock';
import { nextDue } from './compliance';
import { eventKind } from './calendar';
import { customerFacts } from './loyalty';
import { emptyData, type ComplianceKind, type FruitData, type ID, type ItemKind, type PayMethod, type Role } from './types';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Per day at the stall, the crate, what a crate costs, and the price tiles: [kind, units, price]. */
const DEMO: Record<string, { day: number; crate: number; cost: number; tiles: Array<[ItemKind, number, number]> }> = {
  mango: { day: 90, crate: 80, cost: 1500, tiles: [['piece', 1, 30], ['heap', 4, 100]] },
  banana: { day: 120, crate: 120, cost: 700, tiles: [['piece', 1, 10], ['heap', 6, 50]] },
  avocado: { day: 60, crate: 90, cost: 2520, tiles: [['piece', 1, 40], ['heap', 5, 190]] },
  pineapple: { day: 11, crate: 12, cost: 960, tiles: [['piece', 1, 130]] },
  watermelon: { day: 5, crate: 1, cost: 180, tiles: [['piece', 1, 280]] },
  orange: { day: 90, crate: 100, cost: 800, tiles: [['heap', 5, 60], ['heap', 10, 110], ['weight', 1000, 120]] },
  pawpaw: { day: 8, crate: 15, cost: 900, tiles: [['piece', 1, 100]] },
  passion: { day: 130, crate: 150, cost: 900, tiles: [['heap', 10, 100], ['weight', 1000, 220]] },
  apple: { day: 40, crate: 100, cost: 2200, tiles: [['piece', 1, 35], ['weight', 1000, 280]] },
  grapes: { day: 4000, crate: 5000, cost: 1900, tiles: [['weight', 1000, 600]] },
  guava: { day: 40, crate: 120, cost: 500, tiles: [['heap', 6, 40]] },
  lemon: { day: 40, crate: 150, cost: 750, tiles: [['heap', 6, 50]] },
};
const NAMES = ['Mama Achieng', 'Baba Kevin', 'Shiku Demo', 'Otieno Demo', 'Halima Demo', 'Njoroge Demo', 'Wanjiru Demo', 'Kiptoo Demo', 'Akinyi Demo', 'Mutua Demo', 'Zawadi Demo', 'Barasa Demo', 'Chebet Demo', 'Omondi Demo', 'Nyambura Demo', 'Juma Demo', 'Moraa Demo', 'Kamau Demo', 'Atieno Demo', 'Wekesa Demo', 'Rehema Demo'];

/** Who pays by M-Pesa, the most frequent first. Grace pays often and is not in the customer list: the agent notices her. */
const PAYERS = [...NAMES.slice(0, 9), 'Grace Wanjiru', ...NAMES.slice(9)];

export function makeDemo(now = new Date(), days = 45): FruitData {
  const r = rng(20261126);
  const pickOne = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const today = businessDay(now);
  const first = addDays(today, -days);
  const t0 = at(addDays(first, -1), '08:00');
  let d = emptyData();
  const own = (when: string): Actor => ({ id: null, role: 'owner', kind: 'system', now: when });
  d = E.add(d, 'businesses', {
    id: crypto.randomUUID(), slug: 'fruitphil', brand_key: 'fruitphil', name: 'FruitPhil', owner_name: 'Beth', phone: '0700000001', location_text: 'Demo Market, Stall 12', market_name: 'Demo Market', stall_no: '12', lat: -1.2921, lng: 36.8219,
    mpesa_mode: 'till', till_number: '000000', store_number: '', paybill: '', pochi_phone: '', opening_hours: { open: '06:00', close: '20:00' }, business_day_start: '04:30', settings: { ...DEFAULT_SETTINGS, zone_fees: { 'Near the market': 50, 'Up to 3 km': 100, 'Up to 8 km': 200 }, supplier_limit_kes: 6000 },
    plan: 'biashara', plan_rhythm: 'monthly', plan_state: 'active', created_at: t0,
  });
  const staff = (name: string, role: Role, phone: string) => { const s = E.saveStaff(d, own(t0), { name, role, phone, food_cert_expires_on: addDays(today, role === 'seller' ? 40 : 120) }); d = s.data; return s.id; };
  const owner = staff('Beth', 'owner', '0700000001');
  const sellers = [staff('Asha Demo', 'seller', '0700000002'), staff('Brian Demo', 'seller', '0700000003')];
  const rider = staff('Musa Demo', 'delivery', '0700000004');
  const O = (when: string): Actor => ({ id: owner, role: 'owner', kind: 'staff', now: when });

  const pid: Record<string, ID> = {};
  const tiles: Array<{ id: ID; key: string; kind: ItemKind; units: number }> = [];
  for (const c of CATALOGUE) {
    const { words: _w, sells: _s, ...row } = c;
    const p = E.saveProduct(d, own(t0), { ...row, pieces_per_crate_hint: (DEMO[c.key] as { crate: number }).crate });
    d = p.data; pid[c.key] = p.id;
    for (const [kind, qty, price] of (DEMO[c.key] as (typeof DEMO)[string]).tiles) {
      const label = kind === 'heap' ? `${c.name_en} heap of ${qty}` : kind === 'weight' ? `${c.name_en} per kilo` : c.name_en;
      const i = E.savePriceItem(d, own(t0), { product_id: p.id, label, qty, price_kes: price, kind });
      d = i.data; tiles.push({ id: i.id, key: c.key, kind, units: qty });
    }
  }
  const cup = (name_en: string, name_sw: string, kind: 'cup' | 'juice' | 'platter', price: number, lines: Array<[string, number]>) => {
    const p = E.saveProduct(d, own(t0), { name_en, name_sw, kind: kind === 'juice' ? 'juice' : 'cut', stock_unit: 'piece', ripen_days_min: 0, ripen_days_max: 0, life_days: 0 });
    const i = E.savePriceItem(p.data, own(t0), { product_id: p.id, label: name_en, qty: 1, price_kes: price, kind });
    d = E.saveRecipe(i.data, own(t0), i.id, lines.map(([k, qty]) => ({ product_id: pid[k] as ID, qty })));
    return i.id;
  };
  const cups = [cup('Fruit salad cup', 'Kikombe cha saladi', 'cup', 80, [['mango', 0.25], ['pawpaw', 0.1], ['pineapple', 0.1], ['banana', 0.5]]), cup('Watermelon cup', 'Kikombe cha tikiti', 'cup', 40, [['watermelon', 0.08]]), cup('Pineapple cup', 'Kikombe cha nanasi', 'cup', 50, [['pineapple', 0.15]])];
  const juices = [cup('Passion juice', 'Juisi ya pasheni', 'juice', 70, [['passion', 5]]), cup('Mango juice', 'Juisi ya embe', 'juice', 70, [['mango', 1]])];
  const platter = cup('Fruit platter', 'Sahani ya matunda', 'platter', 650, [['mango', 2], ['pawpaw', 0.5], ['pineapple', 0.5], ['watermelon', 0.3], ['orange', 3]]);

  const sup = (name: string, kind: 'wholesaler' | 'broker' | 'farmer') => { const s = E.saveSupplier(d, own(t0), { name, kind, market: 'Demo Market', phone: `07000001${d.suppliers.length}0` }); d = s.data; return s.id; };
  const suppliers = [sup('Wakulima Demo Traders', 'wholesaler'), sup('Soko Kuu Demo', 'wholesaler'), sup('Mto Demo Brokers', 'broker'), sup('Shamba la Demo', 'farmer')];
  const custs: ID[] = [];
  for (const [i, name] of [...NAMES, 'Demo Tower Office', 'Demo Hub Office', 'Demo Hills School', 'Demo Wedding'].entries()) {
    const c = E.saveCustomer(d, own(t0), { name, phone: `07110000${String(i).padStart(2, '0')}`, kind: i < 21 ? 'regular' : i < 23 ? 'office' : i === 23 ? 'school' : 'event', location_text: `Demo Estate ${(i % 6) + 1}`, landmark: pickOne(['Blue gate', 'Next to the clinic', 'Opposite the stage', 'Behind the church']), credit_limit_kes: i === 3 ? 500 : i < 21 ? 3000 : 15000 });
    d = c.data; custs.push(c.id);
  }

  const wdFactor = [0.55, 0.9, 0.95, 1, 1.05, 1.3, 1.25];
  const factor = (day: string) => (wdFactor[weekday(day)] as number) * ([28, 29, 30, 31, 1, 2].includes(Number(day.slice(8))) ? 1.25 : 1);
  // Between midnight and the new day's start, yesterday's trade is complete.
  const endHour = new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10) !== today ? 24 : Number(new Date(now.getTime() + 3 * 3600_000).toISOString().slice(11, 13));
  for (let k = 0; k <= days; k++) {
    const day = addDays(first, k);
    const isToday = day === today;
    const ago = days - k;
    const dawn = isToday && endHour < 6 ? '04:35' : '05:10';
    // Buy what runs low, a different supplier for each group; one bad week from the broker.
    const bad = ago >= 12 && ago <= 18;
    const need = CATALOGUE.filter((c) => productOnHand(d, pid[c.key] as ID) < (DEMO[c.key] as { day: number }).day * factor(day) * 1.35);
    const groups: Array<[ID, string[]]> = [[suppliers[bad ? 2 : 0] as ID, ['mango', 'avocado', 'pawpaw']], [suppliers[1] as ID, ['banana', 'orange', 'apple', 'grapes', 'lemon']], [suppliers[3] as ID, ['pineapple', 'watermelon', 'passion', 'guava']]];
    for (const [supplier_id, keys] of groups) {
      const list = need.filter((c) => keys.includes(c.key));
      if (!list.length) continue;
      const credit = supplier_id === suppliers[0] && k % 9 === 4;
      d = E.recordPurchase(d, O(at(day, dawn)), {
        supplier_id, market: 'Demo Market', method: credit ? 'credit' : 'cash', transport_kes: 150 + Math.round(r() * 4) * 50, fees_kes: 50,
        lines: list.map((c) => { const s = DEMO[c.key] as (typeof DEMO)[string]; const packs = Math.max(1, Math.ceil((s.day * factor(day) * 1.6 - productOnHand(d, pid[c.key] as ID)) / s.crate)); const est = r() < 0.12 && s.crate > 20; return { product_id: pid[c.key] as ID, packs, pack: c.key === 'banana' ? 'bunch' as const : c.key === 'watermelon' ? 'piece' as const : 'crate' as const, qty: est ? null : Math.round(packs * s.crate * (s.crate > 20 ? 0.96 + r() * 0.07 : 1)), cost_kes: Math.round((packs * s.cost * (0.9 + r() * 0.2)) / 10) * 10, ripeness: bad && keys.includes('mango') ? 'very_ripe' as const : 'ripe' as const }; }),
      }).data;
    }
    if (isToday && endHour < 7) break;
    for (const id of [...cups, ...juices]) d = E.makeCups(d, { ...O(at(day, '08:30')), id: sellers[0] as ID }, id, Math.round((id === cups[0] ? 8 : 4) * factor(day))).data;
    // Sales: a morning and an evening peak.
    const n = Math.round(26 * factor(day));
    const times = Array.from({ length: n }, () => { const x = r(); const h = x < 0.38 ? 7 + r() * 2.5 : x < 0.55 ? 10 + r() * 5 : 16.5 + r() * 3; return h; }).sort((a, b) => a - b).filter((h) => !isToday || h < endHour);
    for (const h of times) {
      const when = at(day, `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`);
      const items: E.SaleItem[] = [];
      const lines = 1 + Math.floor(r() * 4);
      for (let j = 0; j < lines; j++) {
        if (r() < 0.16) { items.push({ price_item_id: r() < 0.6 ? pickOne(cups) : pickOne(juices), qty: 1 + Math.floor(r() * 2) }); continue; }
        const t = pickOne(tiles);
        const per = (DEMO[t.key] as { day: number }).day / 8;
        const have = productOnHand(d, pid[t.key] as ID);
        if (t.kind === 'weight') { const grams = 250 * (1 + Math.floor(r() * 4)); if (have > (t.key === 'grapes' ? grams : 12)) items.push({ price_item_id: t.id, grams }); }
        else { const qty = Math.max(1, Math.round((per * (0.5 + r())) / t.units)); if (have >= qty * t.units) items.push({ price_item_id: t.id, qty }); }
      }
      if (!items.length) continue;
      const x = r();
      const method: PayMethod = x < 0.55 ? 'cash' : x < 0.94 ? 'mpesa' : 'credit';
      const actor: Actor = { id: pickOne(sellers), role: 'seller', kind: 'staff', now: when };
      const s = E.recordSale(d, actor, { items, method, customer_id: method === 'credit' ? custs[4 + Math.floor(r() * 8)] : null, allowOverLimit: true });
      d = s.data;
      if (method === 'mpesa' && !(isToday && r() < 0.15)) d = E.receiveMpesa(d, { ...own(when), id: null }, { code: mockCode(r), amount: s.sale.amount_kes, payerName: PAYERS[Math.floor(r() ** 2.4 * PAYERS.length)] as string, payerPhone: '', txTime: when, kind: 'till' }, 'c2b').data;
    }
    const eve = at(day, '20:15');
    if (isToday && endHour < 20) break;
    // What has passed its day is thrown away; the broker's week loses much more.
    for (const b of openBatches(d).filter((y) => y.sell_by <= day)) {
      const p = d.products.find((y) => y.id === b.product_id);
      const left = onHand(d, b);
      const lost = p?.kind === 'fruit' ? Math.ceil(left * (bad ? 0.9 : 0.6)) : left;
      if (lost > 0) d = E.recordSpoilage(d, O(eve), { product_id: b.product_id, qty: lost, batch_id: b.id, reason: p?.kind === 'fruit' ? 'imeoza' : 'unsold' }).data;
    }
    if (k % 2 === 0) d = E.recordExpense(d, O(eve), { category: pickOne(['bags_cups', 'water', 'ice', 'phone'] as const), amount_kes: 50 + Math.floor(r() * 5) * 50 });
    d = E.recordExpense(d, O(eve), { category: 'market_fee', amount_kes: 50 });
    if (weekday(day) === 6) d = E.recordExpense(d, O(eve), { category: 'wages', amount_kes: 2400, paid_from: 'mpesa' });
    // Close: the owner's own drawer. Yesterday nine avocados were missing.
    const counts = ['mango', 'banana', 'avocado', 'orange'].map((key) => ({ product_id: pid[key] as ID, counted: Math.max(0, productOnHand(d, pid[key] as ID) - (ago === 1 && key === 'avocado' ? 9 : 0)) }));
    for (const s of sellers) {
      const last = s === sellers[1];
      const a: Actor = { id: s, role: 'seller', kind: 'staff', now: at(day, last ? '20:25' : '20:20') };
      const float = 1000;
      const probe = E.closeDay(d, a, { opening_float: float, counted_cash: 0, counts: [] });
      const drift = r() < 0.7 ? 0 : -10 * Math.ceil(r() * 6);
      d = E.closeDay(d, a, { opening_float: float, counted_cash: -probe.variance + drift, counts: last ? counts : [] }).data;
    }
    if (k % 7 === 5) for (const c of d.customers.slice(4, 9)) { const bal = d.credit_ledger.filter((l) => l.customer_id === c.id).reduce((s, l) => s + (l.type === 'payment' ? -l.amount_kes : l.amount_kes), 0); if (bal > 0) d = E.recordPayment(d, O(eve), c.id, Math.ceil(bal * 0.8), r() < 0.5 ? 'cash' : 'mpesa'); }
  }

  // Debts in every aging bucket.
  for (const [i, [ago, amount]] of ([[3, 600], [2, 250], [12, 850], [20, 1400], [25, 480], [38, 1900], [41, 700]] as const).entries()) d = E.addDebt(d, O(at(addDays(today, -ago), '10:00')), custs[i === 0 ? 1 : i + 11] as ID, amount, 'Fruit on credit');
  d = E.addDebt(d, O(at(addDays(today, -9), '10:00')), custs[0] as ID, 1500, 'Office fruit');
  // Orders: most done, a few open today and tomorrow, some not paid.
  for (let i = 0; i < 40; i++) {
    const ago = i < 32 ? 40 - i : i < 36 ? 0 : -1 - (i - 36);
    const day = addDays(today, -ago);
    const made = at(addDays(today, -Math.max(1, ago + 1)), '15:00');
    const o = E.createOrder(d, O(made), { customer_id: custs[i % 5 === 0 ? 21 + (i % 4) : 5 + (i % 14)] as ID, items: i % 3 === 0 ? [{ price_item_id: platter, qty: 1 + (i % 3) }] : [{ price_item_id: pickOne(tiles.filter((t) => t.kind === 'heap')).id, qty: 2 + (i % 4) }, { price_item_id: cups[0] as ID, qty: 3 + (i % 5) }], scheduled_for: day, window: pickOne(['asubuhi', 'mchana', '10:00', '16:30']), pickup: i % 4 === 1, fee_kes: 100, placed_via: pickOne(['app', 'phone', 'whatsapp', 'order_page'] as const), rider_id: i % 4 === 1 ? null : rider });
    d = o.data;
    if (ago > 0) {
      const done = at(day, i % 6 === 0 ? '17:40' : '10:20');
      d = i === 7 ? E.setOrderStatus(d, O(done), o.order.id, 'cancelled') : E.setOrderStatus(d, O(done), o.order.id, o.order.pickup ? 'collected' : 'delivered');
      if (i !== 7 && i % 9 !== 2) d = E.payOrder(d, O(done), o.order.id, r() < 0.5 ? 'cash' : 'mpesa');
    } else if (i === 33) d = E.setOrderStatus(d, O(now.toISOString()), o.order.id, 'packed');
  }
  // M-Pesa that needs a person: three unmatched, one suspicious.
  const recent = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  for (const [i, amount] of [200, 650, 80].entries()) d = E.receiveMpesa(d, own(recent(90 + i * 40)), { code: mockCode(r), amount, payerName: ['Peris Demo', 'Demo Tower Office', 'Kevin Demo'][i], payerPhone: '', txTime: recent(90 + i * 40), kind: 'till' }).data;
  d = E.receiveMpesa(d, own(recent(200)), { code: 'TAAAAAAA11', amount: 5000, payerName: 'Unknown Demo', payerPhone: '', txTime: recent(200), kind: 'send_money' }).data;
  // People who came often have had their gifts, all but the one who comes most: hers is ready today.
  const often = customerFacts(d, today).filter((f) => f.ready);
  for (const [i, f] of often.slice(1).entries()) d = E.giveReward(d, O(at(addDays(today, -Math.max(1, Math.round(((2 + i * 3) % 9) * 30 / f.visits_30))), '12:00')), { customer_id: f.customer.id, gift: 'a free fruit cup', visits: 10 });
  for (const f of customerFacts(d, today).slice(1).filter((x) => x.ready)) d = E.giveReward(d, O(at(addDays(today, -3), '12:00')), { customer_id: f.customer.id, gift: 'a free fruit cup', visits: 10 });
  const ask = (day: string): Actor => ({ ...O(at(day, '08:00')), kind: 'assistant' });
  const named = (n: string) => d.customers.find((c) => c.name === n)?.id as ID;
  d = E.patch(d, 'customers', named('Mama Achieng'), { favourite: true, nickname: 'Mama A' });
  d = E.patch(d, 'customers', named('Halima Demo'), { birthday: today.slice(5) });
  d = E.keepInMind(d, ask(addDays(today, -9)), { text: 'Mama Achieng likes her mangoes ripe', about: 'customer', about_id: named('Mama Achieng') }).data;
  d = E.keepInMind(d, ask(addDays(today, -4)), { text: 'Baba Kevin pays his debt on Fridays', about: 'customer', about_id: named('Baba Kevin') }).data;
  // The calendar: things that come back, and a few that do not.
  const book = (title: string, starts_on: string, start_time: string | null, x: Partial<FruitData['calendar_events'][number]> = {}) => { d = E.saveEvent(d, ask(addDays(today, -20)), { title, starts_on, start_time, kind: eventKind(title), ...x }).data; };
  const next = (wd: number) => addDays(today, ((wd - weekday(today) + 7) % 7));
  const past = addDays(today, -21);
  book('Buy ice', addDays(past, (1 - weekday(past) + 7) % 7), '05:30', { repeat: 'weekly' });
  book('Pay the stall rent', `${today.slice(0, 8)}05` < today ? addDays(`${today.slice(0, 8)}05`, 0) : `${today.slice(0, 8)}05`, '09:00', { repeat: 'monthly', remind_days: [2] });
  book('Pay the staff', next(6), '18:00', { repeat: 'weekly' });
  book('Sharpen the knives', addDays(today, 3), '07:00', { repeat: 'every', repeat_every: 14 });
  book('Call Demo Tower Office about their order', addDays(today, 1), '15:00');
  book('Clean the juice machine', today, '19:30', { repeat: 'daily', staff_id: null });
  book('Fruit for the wedding', addDays(today, 5), '08:00', { remind_days: [3, 1], notes: 'Six platters and forty fruit salad cups' });
  const due = (kind: ComplianceKind, interval: number, doneAgo: number, note: string, subject_id: ID | null = null) => { d = E.saveCompliance(d, own(t0), { kind, interval_days: interval, next_due_on: nextDue(addDays(today, -doneAgo), interval), note, subject_id }).data; };
  due('scale_stamp', 365, 371, 'Weights and Measures, demo certificate');
  due('business_permit', 365, 200, 'Demo county permit');
  due('food_certificate', 182, 171, 'Asha Demo', sellers[0] as ID);
  due('stall_rent', 30, 12, 'Stall 12');
  due('price_board', 90, 30, '');
  return d;
}
