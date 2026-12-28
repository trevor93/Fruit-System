// Settings (section 8 item 15). Everyone has their profile, language and look; the owner has the business.
import { useEffect, useMemo, useState } from 'react';
import { Camera, ChevronRight, Copy, Download, KeyRound, Moon, Plus, Sun, Trash2 } from 'lucide-react';
import {
  CATALOGUE, exportAll, kes, normalizePhone, priceAdvice, priceList, PLANS, saveBusiness, savePriceItem, saveProduct, saveRecipe, saveStaff, slugify, type BrandKey, type Business, type ItemKind, type PriceItem, type Product, type Settings,
} from '@fruit/shared';
import { useApp, useCan, useDay, useUser, type Theme } from '@/lib/store';
import { pick, useBiz, useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { checkPin, savePin, validPin } from '@/lib/pin';
import { pickPhoto } from '@/lib/photo';
import { saveFile } from '@/lib/file';
import { PACKS } from '@/brand/packs';
import { FruitArt, artKey } from '@/brand/fruits';
import { Avatar } from '@/components/Chrome';
import { InstallApp } from '@/components/InstallApp';
import { PinPad } from '@/components/PinPad';
import { Btn, Card, Chips, Field, H2, List, Page, Pill, Row, Segmented, Sheet, Stepper, Switch, cx, inputCls, numOf } from '@/components/ui';
import { kindLabel } from './Onboarding';

type Part = 'profile' | 'business' | 'prices' | 'mpesa' | 'rules' | 'delivery' | 'assistant' | 'plan' | 'about';
export function Mipangilio() {
  const t = useT();
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const can = useCan();
  const theme = useApp((s) => s.theme);
  const setTheme = useApp((s) => s.setTheme);
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  const [part, setPart] = useState<Part | null>(null);
  useEffect(() => { if (intent) { setPart(intent as Part); clearIntent(); } }, [intent]);
  const parts: Array<[Part, string, string]> = [
    ['profile', t.my_profile, t.my_profile_sub],
    ...(can('settings') ? ([['business', t.set_business, t.set_business_sub], ['prices', t.set_prices, t.set_prices_sub], ['mpesa', t.set_mpesa, t.set_mpesa_sub], ['delivery', t.set_delivery, t.set_delivery_sub], ['rules', t.set_rules, t.set_rules_sub], ['assistant', t.set_assistant, t.set_assistant_sub], ['plan', t.set_plan, t.set_plan_sub]] as Array<[Part, string, string]>) : []),
    ['about', t.about_app, t.about_sub],
  ];
  const close = () => setPart(null);
  if (part === 'prices') return <Prices onBack={close} />;
  return (
    <Page title={t.mipangilio} back>
      <div className="grid gap-3">
        <Segmented label={t.language} value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'sw', label: 'Kiswahili' }]} />
        <Segmented<Theme> label={t.look} value={theme} onChange={setTheme} options={[{ value: 'dark', label: t.dark, icon: <Moon size={18} /> }, { value: 'light', label: t.light_sun, icon: <Sun size={18} /> }]} />
      </div>
      <List className="mt-4">{parts.map(([k, title, sub]) => <Row key={k} title={title} sub={sub} valueSub={<ChevronRight size={18} />} onClick={() => setPart(k)} />)}</List>
      <InstallApp />
      {part === 'profile' && <Profile onClose={close} />}
      {part === 'about' && <About onClose={close} />}
      {part && !['profile', 'about', 'prices'].includes(part) && <BizSheet part={part} onClose={close} />}
    </Page>
  );
}

function Profile({ onClose }: { onClose: () => void }) {
  const t = useT();
  const user = useUser()!;
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const [f, setF] = useState({ name: user.name, phone: user.phone, photo: user.photo });
  const [pin, setPin] = useState<{ step: 'old' | 'new' | 'again'; v: string; next: string } | null>(null);
  const typed = async (v: string) => {
    if (!pin) return;
    setPin({ ...pin, v });
    if (!validPin(v)) return;
    if (pin.step === 'old') { const r = await checkPin(user.id, v); if (r === 'ok' || r === 'none') setPin({ step: 'new', v: '', next: '' }); else { toast(r === 'locked' ? t.lock_locked : t.lock_wrong, 'err'); setPin({ ...pin, v: '' }); } }
    else if (pin.step === 'new') setPin({ step: 'again', v: '', next: v });
    else if (v !== pin.next) { toast(t.pin_mismatch, 'err'); setPin({ step: 'new', v: '', next: '' }); }
    else {
      if (LIVE) { const r = await (await import('@/lib/cloud')).setStaffPin(user.id, v); if (r.error) { toast(r.error, 'err'); return; } }
      await savePin(user.id, v);
      toast(t.pin_changed);
      setPin(null);
    }
  };
  return (
    <Sheet open onClose={onClose} title={t.my_profile} footer={pin ? undefined : <Btn big className="w-full" disabled={!f.name.trim()} onClick={() => { if (act((d, a) => saveStaff(d, { ...a, role: 'owner' }, { id: user.id, name: f.name.trim(), phone: normalizePhone(f.phone) ?? f.phone, photo: f.photo }).data, t.saved)) onClose(); }}>{t.save}</Btn>}>
      {pin ? <div><p className="text-center text-s16 font-bold">{pin.step === 'old' ? t.pin_old : pin.step === 'new' ? t.pin_new : t.pin_again}</p><PinPad value={pin.v} onChange={(v) => void typed(v)} /></div> : (
        <div className="grid gap-4">
          <div className="flex items-center gap-4"><Avatar name={f.name || '?'} photo={f.photo} size={72} /><label className="press flex min-h-[48px] cursor-pointer items-center gap-2 text-s16 font-bold text-accent"><Camera size={20} />{t.photo}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const x = e.target.files?.[0]; if (x) void pickPhoto(x).then((photo) => setF((y) => ({ ...y, photo }))).catch(() => toast(t.photo_bad, 'err')); }} /></label>{f.photo && <button aria-label={t.delete} onClick={() => setF({ ...f, photo: null })} className="press grid h-12 w-12 place-items-center text-dim"><Trash2 size={20} /></button>}</div>
          <Field label={t.name}><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label={t.phone}><input className={inputCls} inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Btn tone="plain" onClick={() => setPin({ step: 'old', v: '', next: '' })}><KeyRound size={18} />{t.change_pin}</Btn>
        </div>
      )}
    </Sheet>
  );
}

function BizSheet({ part, onClose }: { part: Part; onClose: () => void }) {
  const t = useT();
  const b = useBiz();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const [f, setF] = useState<Business>(b);
  const [zone, setZone] = useState({ name: '', fee: '' });
  const s = f.settings;
  const set = (p: Partial<Settings>) => setF({ ...f, settings: { ...s, ...p } });
  const save = () => { if (act((d, a) => saveBusiness(d, a, { ...f, phone: normalizePhone(f.phone) ?? f.phone, slug: b.slug || slugify(f.name) }), t.saved)) onClose(); };
  const n = (label: string, key: 'cash_tolerance_kes' | 'shrink_tolerance_pct' | 'markdown_step_pct' | 'plan_buffer_pct' | 'target_margin_pct' | 'supplier_limit_kes', hint: string) => <Field label={label} hint={hint}><input className={cx(inputCls, 'num')} inputMode="numeric" value={String(s[key])} onChange={(e) => set({ [key]: numOf(e.target.value) })} /></Field>;
  const titles: Partial<Record<Part, string>> = { business: t.set_business, mpesa: t.set_mpesa, rules: t.set_rules, delivery: t.set_delivery, assistant: t.set_assistant, plan: t.set_plan };
  const month = useDay().slice(0, 7);
  const used = data.assistant_usage.find((u) => u.month === month)?.actions ?? 0;
  return (
    <Sheet open onClose={onClose} title={titles[part] ?? ''} footer={part === 'plan' ? undefined : <Btn big className="w-full" onClick={save}>{t.save}</Btn>}>
      <div className="grid gap-4">
        {part === 'business' && (
          <>
            <Field label={t.ob_business}><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label={t.ob_look} group><Chips<BrandKey> label={t.ob_look} value={f.brand_key} onChange={(brand_key) => setF({ ...f, brand_key })} options={(Object.keys(PACKS) as BrandKey[]).map((k) => ({ value: k, label: k === 'custom' ? t.ob_own_name : PACKS[k].name }))} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label={t.ob_market}><input className={inputCls} value={f.market_name} onChange={(e) => setF({ ...f, market_name: e.target.value })} /></Field><Field label={t.ob_stall}><input className={inputCls} value={f.stall_no} onChange={(e) => setF({ ...f, stall_no: e.target.value })} /></Field></div>
            <Field label={t.phone}><input className={inputCls} inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label={t.opens}><input type="time" className={inputCls} value={f.opening_hours.open} onChange={(e) => setF({ ...f, opening_hours: { ...f.opening_hours, open: e.target.value } })} /></Field><Field label={t.closes}><input type="time" className={inputCls} value={f.opening_hours.close} onChange={(e) => setF({ ...f, opening_hours: { ...f.opening_hours, close: e.target.value } })} /></Field></div>
            <div className="rounded-xl bg-sunk p-3"><p className="text-s14 text-dim">{t.order_link}</p><p className="break-all text-s16 font-semibold">{`${window.location.origin}/o/${b.slug}`}</p><Btn tone="quiet" className="-ml-4" onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/o/${b.slug}`).then(() => toast(t.copied)).catch(() => toast(t.try_again, 'err'))}><Copy size={18} />{t.copy}</Btn></div>
          </>
        )}
        {part === 'mpesa' && (
          <>
            <Chips label={t.set_mpesa} value={f.mpesa_mode} onChange={(mpesa_mode) => setF({ ...f, mpesa_mode })} options={[{ value: 'till', label: t.mp_till }, { value: 'paybill', label: t.mp_paybill }, { value: 'pochi', label: t.mp_pochi }, { value: 'none', label: t.mp_none }]} />
            {f.mpesa_mode === 'till' && <div className="grid grid-cols-2 gap-3"><Field label={t.till_number}><input className={cx(inputCls, 'num')} inputMode="numeric" value={f.till_number} onChange={(e) => setF({ ...f, till_number: e.target.value })} /></Field><Field label={t.store_number}><input className={cx(inputCls, 'num')} inputMode="numeric" value={f.store_number} onChange={(e) => setF({ ...f, store_number: e.target.value })} /></Field></div>}
            {f.mpesa_mode === 'paybill' && <Field label={t.mp_paybill}><input className={cx(inputCls, 'num')} inputMode="numeric" value={f.paybill} onChange={(e) => setF({ ...f, paybill: e.target.value })} /></Field>}
            {f.mpesa_mode === 'pochi' && <Field label={t.mp_pochi}><input className={cx(inputCls, 'num')} inputMode="tel" value={f.pochi_phone} onChange={(e) => setF({ ...f, pochi_phone: e.target.value })} /></Field>}
            <p className="text-s14 text-dim">{t.mpesa_note}</p>
          </>
        )}
        {part === 'rules' && (
          <>
            {n(t.r_cash, 'cash_tolerance_kes', t.r_cash_h)}{n(t.r_shrink, 'shrink_tolerance_pct', t.r_shrink_h)}{n(t.r_markdown, 'markdown_step_pct', t.r_markdown_h)}{n(t.r_buffer, 'plan_buffer_pct', t.r_buffer_h)}{n(t.r_margin, 'target_margin_pct', t.r_margin_h)}{n(t.r_supplier, 'supplier_limit_kes', t.r_supplier_h)}
            <Switch on={s.food_prompts} onChange={(food_prompts) => set({ food_prompts })} label={t.food_prompts} sub={t.food_prompts_h} />
            <Switch on={s.sound} onChange={(sound) => set({ sound })} label={t.sale_sound} />
          </>
        )}
        {part === 'delivery' && (
          <>
            <p className="text-s16 text-dim">{t.zones_hint}</p>
            {Object.entries(s.zone_fees).map(([z, fee]) => <div key={z} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-s16 font-semibold">{z}</span><input aria-label={`${t.delivery_fee}: ${z}`} className={cx(inputCls, 'num !w-28')} inputMode="numeric" value={String(fee)} onChange={(e) => set({ zone_fees: { ...s.zone_fees, [z]: numOf(e.target.value) } })} /><button aria-label={t.remove(z)} onClick={() => { const { [z]: _gone, ...rest } = s.zone_fees; set({ zone_fees: rest }); }} className="press grid h-12 w-12 place-items-center text-dim"><Trash2 size={18} /></button></div>)}
            <div className="grid grid-cols-[1fr_96px_48px] items-end gap-2"><Field label={t.zone}><input className={inputCls} value={zone.name} onChange={(e) => setZone({ ...zone, name: e.target.value })} /></Field><Field label="KSh"><input className={cx(inputCls, 'num')} inputMode="numeric" value={zone.fee} onChange={(e) => setZone({ ...zone, fee: e.target.value })} /></Field><button aria-label={t.add} disabled={!zone.name.trim()} onClick={() => { set({ zone_fees: { ...s.zone_fees, [zone.name.trim()]: numOf(zone.fee) } }); setZone({ name: '', fee: '' }); }} className="press grid h-12 w-12 place-items-center rounded-full bg-orange text-black disabled:opacity-40"><Plus size={20} /></button></div>
          </>
        )}
        {part === 'assistant' && (
          <>
            <Switch on={s.voice} onChange={(voice) => set({ voice })} label={t.voice_replies} sub={t.voice_replies_h} />
            <Switch on={s.auto_receipts} onChange={(auto_receipts) => set({ auto_receipts })} label={t.auto_receipts} sub={t.auto_receipts_h} />
            <div><p className="mb-1 text-s14 font-semibold text-dim">{t.brief_times}</p><p className="text-s16">{t.brief_times_h(s.brief_times.dawn, s.brief_times.midday, s.brief_times.evening)}</p></div>
          </>
        )}
        {part === 'plan' && (
          <>
            <Card><div className="flex items-center justify-between gap-3"><p className="wide text-s20 font-bold capitalize">{b.plan}</p><Pill tone={b.plan_state === 'active' ? 'leaf' : 'ripe'}>{t[`ps_${b.plan_state}`]}</Pill></div><p className="narrow mt-1 text-s28 font-extrabold">{kes(PLANS[b.plan][b.plan_rhythm])}<span className="text-s14 font-semibold text-dim"> {t[`rh_${b.plan_rhythm}`]}</span></p><p className="mt-2 text-s16">{t.actions_used(used, PLANS[b.plan].actions)}</p></Card>
            <p className="text-s16 text-dim">{t.plan_change}</p>
            <Btn tone="plain" onClick={() => { void saveFile(`${b.slug}.json`, JSON.stringify(data, null, 1), 'application/json'); for (const x of exportAll(data)) void saveFile(`${b.slug}-${x.name}`, x.csv); toast(t.exported); }}><Download size={18} />{t.export_all}</Btn>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Fruit, prices and recipes. */
function Prices({ onBack }: { onBack: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const p = data.products.find((x) => x.id === open);
  return (
    <div className="mx-auto w-full max-w-[520px] px-4">
      <div className="flex min-h-[56px] items-center gap-1 pt-2"><button aria-label={t.back} onClick={onBack} className="press -ml-3 grid h-12 w-12 place-items-center"><ChevronRight size={26} className="rotate-180" /></button><h1 className="wide flex-1 text-s28 font-extrabold">{t.set_prices}</h1><Btn onClick={() => setAdding(true)}><Plus size={18} />{t.add}</Btn></div>
      <List className="mt-3">{[...data.products].sort((a, b) => Number(b.active) - Number(a.active) || a.sort - b.sort).map((x) => <Row key={x.id} className={x.active ? '' : 'opacity-50'} icon={<FruitArt k={artKey(x)} photo={x.photo} size={40} />} title={pick(lang, x)} sub={priceList(data).filter((i) => i.product_id === x.id).map((i) => `${kindLabel(t, i.kind, i.qty)} ${kes(i.price_kes)}`).join(', ') || t.no_price_yet} onClick={() => setOpen(x.id)} />)}</List>
      {p && <ProductForm p={p} onClose={() => setOpen(null)} />}
      {adding && <AddFruit onClose={() => setAdding(false)} onMade={(id) => { setAdding(false); setOpen(id); }} />}
    </div>
  );
}
function AddFruit({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Product['kind']>('fruit');
  const have = new Set(data.products.map((p) => p.key));
  const make = (p: Partial<Product>) => { let id = ''; if (act((d, a) => { const r = saveProduct(d, a, p); id = r.id; return r.data; })) onMade(id); };
  return (
    <Sheet open onClose={onClose} title={t.add_fruit}>
      <div className="grid grid-cols-3 gap-2">{CATALOGUE.filter((c) => !have.has(c.key)).map(({ words: _w, sells: _s, ...c }) => <button key={c.key} onClick={() => make(c)} className="press flex min-h-[92px] flex-col items-center justify-center gap-1 nm-card !rounded-panel px-1 text-s14 font-bold"><FruitArt k={c.key ?? 'other'} size={38} />{pick(lang, c)}</button>)}</div>
      <H2>{t.something_else}</H2>
      <div className="grid gap-3"><Field label={t.name}><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Segmented label={t.kind} value={kind} onChange={setKind} options={[{ value: 'fruit', label: t.k_fruit }, { value: 'cut', label: t.k_cut }, { value: 'juice', label: t.k_juice }, { value: 'other', label: t.k_other }]} />
        <Btn disabled={name.trim().length < 2} onClick={() => make({ name_en: name.trim(), name_sw: name.trim(), kind, ...(kind === 'cut' || kind === 'juice' ? { life_days: 0, ripen_days_max: 0 } : {}) })}>{t.add}</Btn></div>
    </Sheet>
  );
}
const KINDS_FOR: Record<Product['kind'], ItemKind[]> = { fruit: ['piece', 'heap', 'weight', 'crate'], cut: ['cup', 'platter'], juice: ['juice'], other: ['piece', 'weight', 'platter'] };
function ProductForm({ p, onClose }: { p: Product; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const [f, setF] = useState(p);
  const [items, setItems] = useState<Array<Partial<PriceItem> & { kind: ItemKind; qty: number }>>(() => data.price_items.filter((i) => i.product_id === p.id && i.active));
  const made = p.kind !== 'fruit';
  const [recipe, setRecipe] = useState<Record<string, string>>(() => { const i = items[0]; return Object.fromEntries((data.recipes.find((r) => r.price_item_id === i?.id)?.lines ?? []).map((l) => [l.product_id, String(l.qty)])); });
  const fruit = useMemo(() => data.products.filter((x) => x.kind === 'fruit' && x.active), [data.products]);
  const label = (i: { kind: ItemKind; qty: number }) => (i.kind === 'heap' ? `${f.name_en} heap of ${i.qty}` : i.kind === 'weight' ? `${f.name_en} per kilo` : i.kind === 'crate' ? `${f.name_en} crate` : f.name_en);
  const save = () => {
    // A crate sold whole takes a whole crate from the stock, so its size must be known.
    const crate = f.pieces_per_crate_hint ?? 0;
    if (!crate && items.some((i) => i.kind === 'crate')) { toast(t.crate_size, 'err'); return; }
    const ok = act((d0, a) => {
      let d = saveProduct(d0, a, { ...f, name_en: f.name_en.trim(), name_sw: f.name_sw.trim() || f.name_en.trim() }).data;
      const keep = new Set(items.map((i) => i.id));
      for (const old of d.price_items.filter((i) => i.product_id === p.id && i.active && !keep.has(i.id))) d = savePriceItem(d, a, { id: old.id, active: false }).data;
      for (const i of items) {
        const r = savePriceItem(d, a, { ...i, qty: i.kind === 'crate' ? crate : i.qty, product_id: p.id, label: label(i), price_kes: i.price_kes ?? 0, active: true });
        d = r.data;
        if (made) d = saveRecipe(d, a, r.id, Object.entries(recipe).map(([product_id, q]) => ({ product_id, qty: Number(q) || 0 })));
      }
      return d;
    }, t.saved);
    if (ok) onClose();
  };
  return (
    <Sheet open onClose={onClose} title={pick(lang, p)} footer={<Btn big className="w-full" disabled={!f.name_en.trim() || items.some((i) => !i.price_kes)} onClick={save}>{t.save}</Btn>}>
      <div className="grid gap-4">
        <div className="flex items-center gap-4"><FruitArt k={artKey(f)} photo={f.photo} size={64} /><label className="press flex min-h-[48px] cursor-pointer items-center gap-2 text-s16 font-bold text-accent"><Camera size={20} />{t.photo}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const x = e.target.files?.[0]; if (x) void pickPhoto(x).then((photo) => setF((y) => ({ ...y, photo }))).catch(() => toast(t.photo_bad, 'err')); }} /></label></div>
        <div className="grid grid-cols-2 gap-3"><Field label="English"><input className={inputCls} value={f.name_en} onChange={(e) => setF({ ...f, name_en: e.target.value })} /></Field><Field label="Kiswahili"><input className={inputCls} value={f.name_sw} onChange={(e) => setF({ ...f, name_sw: e.target.value })} /></Field></div>
        <Field label={t.prices} group>
          <div className="grid gap-3">
            {items.map((i, k) => { const set = (x: Partial<PriceItem>) => setItems(items.map((y, j) => (j === k ? { ...y, ...x } : y))); const tip = i.id ? priceAdvice(data, i as PriceItem) : null; return (
              <div key={i.id ?? k} className="nm-card p-4">
                <div className="flex items-center justify-between gap-2"><span className="text-s16 font-semibold">{kindLabel(t, i.kind, i.qty)}</span><button aria-label={t.remove(kindLabel(t, i.kind, i.qty))} onClick={() => setItems(items.filter((_, j) => j !== k))} className="press grid h-11 w-11 place-items-center text-dim"><Trash2 size={18} /></button></div>
                <div className="flex items-center gap-3"><input aria-label={`${t.price}: ${kindLabel(t, i.kind, i.qty)}`} className={cx(inputCls, 'num text-s20 font-bold')} inputMode="numeric" placeholder="KSh" value={i.price_kes || ''} onChange={(e) => set({ price_kes: numOf(e.target.value) })} />{i.kind === 'heap' && <Stepper label={t.in_heap} min={2} max={60} value={i.qty} onChange={(qty) => set({ qty })} />}</div>
                {tip !== null && tip > (i.price_kes ?? 0) && <button onClick={() => set({ price_kes: tip })} className="mt-1 min-h-[44px] text-left text-s14 font-semibold text-ripe">{t.price_tip(kes(tip))}</button>}
              </div>
            ); })}
            <div className="flex flex-wrap gap-2">{(p.stock_unit === 'gram' ? ['weight' as const] : KINDS_FOR[p.kind]).map((k) => <Btn key={k} tone="plain" onClick={() => setItems([...items, { kind: k, qty: k === 'weight' ? 1000 : k === 'heap' ? 5 : 1, price_kes: 0 }])}><Plus size={16} />{t[`kind_${k}`]}</Btn>)}</div>
          </div>
        </Field>
        {made && <Field label={t.recipe} group hint={t.recipe_h}><div className="grid gap-2">{fruit.map((x) => <label key={x.id} className="flex items-center gap-3"><FruitArt k={artKey(x)} photo={x.photo} size={32} /><span className="min-w-0 flex-1 text-s16">{pick(lang, x)}{x.stock_unit === 'gram' && <span className="text-dim"> (g)</span>}</span><input className={cx(inputCls, 'num !w-24 text-right')} inputMode="decimal" value={recipe[x.id] ?? ''} onChange={(e) => setRecipe({ ...recipe, [x.id]: e.target.value.replace(/[^\d.]/g, '') })} /></label>)}</div></Field>}
        {!made && (
          <>
            <div className="grid grid-cols-2 gap-3"><Field label={t.days_to_ripen}><input className={cx(inputCls, 'num')} inputMode="numeric" value={String(f.ripen_days_max)} onChange={(e) => setF({ ...f, ripen_days_max: numOf(e.target.value), ripen_days_min: Math.min(f.ripen_days_min, numOf(e.target.value)) })} /></Field><Field label={t.days_it_lasts}><input className={cx(inputCls, 'num')} inputMode="numeric" value={String(f.life_days)} onChange={(e) => setF({ ...f, life_days: numOf(e.target.value) })} /></Field></div>
            {f.stock_unit === 'piece' && items.some((i) => i.kind === 'weight') && <Field label={t.one_weighs} hint={t.one_weighs_h}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="150" value={f.grams_per_piece_hint ?? ''} onChange={(e) => setF({ ...f, grams_per_piece_hint: numOf(e.target.value) || null })} /></Field>}
            {f.stock_unit === 'piece' && <Field label={t.usual_crate} hint={t.usual_crate_h}><input className={cx(inputCls, 'num')} inputMode="numeric" value={f.pieces_per_crate_hint ?? ''} onChange={(e) => setF({ ...f, pieces_per_crate_hint: numOf(e.target.value) || null })} /></Field>}
          </>
        )}
        <Switch on={f.active} onChange={(active) => setF({ ...f, active })} label={t.on_sale} sub={t.on_sale_h} />
      </div>
    </Sheet>
  );
}

function About({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <Sheet open onClose={onClose} title={t.about_app}>
      <div className="grid gap-3 text-s16"><p>{t.made_by}</p><p>{t.help_line} <a className="font-bold text-accent" href="https://wa.me/254751772123">+254 751 772 123</a></p><p className="text-s14 text-dim">{t.credits}</p></div>
    </Sheet>
  );
}
