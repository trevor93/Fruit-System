// Buy (section 8 item 3): a purchase in under a minute. Tap what you bought, how many packs, what you paid; count them
// or let the crate size stand until the next count. The owner sees the cost of each piece as they type.
import { useEffect, useMemo, useState } from 'react';
import { Banknote, HandCoins, Plus, X } from 'lucide-react';
import { MpesaIcon } from '@/components/ServiceIcons';
import {
  bought, buyingPlan, kes, landedCosts, lastPackSize, pricePurchase, recordPurchase, saveSupplier, sum, supplierBalances, units, type Pack, type PayMethod, type Product, type Ripeness,
} from '@fruit/shared';
import { useApp, useCan, useDay } from '@/lib/store';
import { pick, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { Btn, Chips, Empty, Field, H2, List, Page, Row, Segmented, Sheet, Stepper, Switch, cx, inputCls, numOf } from '@/components/ui';

interface Line { key: number; product_id: string; packs: number; pack: Pack; qty: string; cost: string; ripeness: Ripeness; grade: string }
let key = 0;
const packOf = (p: Product): Pack => (p.key === 'banana' ? 'bunch' : p.stock_unit === 'gram' ? 'box' : p.key === 'watermelon' ? 'piece' : 'crate');

export function Nunua() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const go = useApp((s) => s.go);
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const day = useDay();
  const can = useCan();
  const owner = can('see_costs');
  const [lines, setLines] = useState<Line[]>([]);
  const [supplier, setSupplier] = useState<string | null>(null);
  const [newSupplier, setNewSupplier] = useState<string | null>(null);
  const [transport, setTransport] = useState('');
  const [fees, setFees] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [paid, setPaid] = useState('');
  const [box, setBox] = useState(false);
  const fruit = data.products.filter((p) => p.active && p.kind === 'fruit');
  const addLine = (p: Product) => setLines((l) => [...l, { key: ++key, product_id: p.id, packs: 1, pack: packOf(p), qty: '', cost: '', ripeness: 'ripe', grade: '' }]);
  useEffect(() => { if (!intent) return; const p = fruit.find((x) => x.id === intent); if (p) addLine(p); clearIntent(); }, [intent]);
  const plan = useMemo(() => buyingPlan(data, day), [data, day]);
  const set = (k: number, p: Partial<Line>) => setLines(lines.map((l) => (l.key === k ? { ...l, ...p } : l)));
  const goods = sum(lines, (l) => numOf(l.cost));
  const landed = landedCosts(lines.map((l) => ({ cost_kes: numOf(l.cost) })), numOf(transport) + numOf(fees));
  const owed = supplierBalances(data.supplier_ledger);
  const unitsOf = (l: Line, p: Product): number | null => (numOf(l.qty) ? (p.stock_unit === 'gram' ? Math.round(Number(l.qty) * 1000) : numOf(l.qty)) : l.pack === 'piece' ? l.packs * (p.stock_unit === 'gram' ? 1000 : 1) : ((x) => (x ? x * l.packs : null))(lastPackSize(data, p.id, l.pack) ?? p.pieces_per_crate_hint));
  // A seller does not price the fruit, but says what left the box, or the box looks short when they close.
  const took = !owner && box && method !== 'mpesa';
  const ready = lines.length > 0 && (!took || numOf(paid) > 0) && lines.every((l) => unitsOf(l, data.products.find((p) => p.id === l.product_id)!)) && (!owner || lines.every((l) => numOf(l.cost) > 0));

  const save = () => {
    const ok = act((d, a) => recordPurchase(d, a, {
      supplier_id: supplier, method, transport_kes: numOf(transport), fees_kes: numOf(fees), from_box: box, paid_kes: method === 'credit' || took ? numOf(paid) : undefined,
      lines: lines.map((l) => { const p = d.products.find((x) => x.id === l.product_id)!; return { product_id: l.product_id, packs: l.packs, pack: l.pack, qty: l.qty || l.pack === 'piece' ? unitsOf(l, p) : null, cost_kes: numOf(l.cost), ripeness: l.ripeness, grade: l.grade || null }; }),
    }).data, t.bought_ok, true);
    if (ok) { setLines([]); setTransport(''); setFees(''); setPaid(''); go('stoo'); }
  };

  return (
    <Page title={t.nunua} back sub={lines.length ? undefined : t.buy_hint}>
      {!fruit.length && <Empty text={t.no_products} action={can('settings') ? <Btn onClick={() => go('mipangilio', 'prices')}>{t.add_fruit}</Btn> : undefined} />}
      <div className="grid gap-3">
        {lines.map((l, i) => {
          const p = data.products.find((x) => x.id === l.product_id)!;
          const n = unitsOf(l, p);
          const each = owner && n && numOf(l.cost) ? (landed[i] as number) / n : null;
          return (
            <section key={l.key} className="nm-card p-4" aria-label={pick(lang, p)}>
              <div className="flex items-center gap-3"><FruitArt k={artKey(p)} photo={p.photo} size={44} /><h2 className="wide min-w-0 flex-1 text-s20 font-bold">{pick(lang, p)}</h2><button aria-label={t.remove(pick(lang, p))} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="press grid h-12 w-12 place-items-center text-dim"><X size={20} /></button></div>
              <div className="mt-3 grid gap-3">
                <div className="flex items-center gap-3">
                  <Stepper label={t.packs} value={l.packs} min={1} max={500} onChange={(packs) => set(l.key, { packs })} />
                  <select aria-label={t.pack} className={inputCls} value={l.pack} onChange={(e) => set(l.key, { pack: e.target.value as Pack, ...(e.target.value === 'piece' ? { qty: '' } : {}) })}>{(['crate', 'sack', 'box', 'bunch', 'piece'] as Pack[]).map((x) => <option key={x} value={x}>{x === 'piece' && p.stock_unit === 'gram' ? t.pack_kg : t[`pack_${x}`]}</option>)}</select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {l.pack !== 'piece' && <Field label={p.stock_unit === 'gram' ? t.weighed_kg : t.counted_pieces}><input className={cx(inputCls, 'num')} inputMode="decimal" value={l.qty} placeholder={n && !l.qty ? `≈ ${units(n, p.stock_unit)}` : '?'} onChange={(e) => set(l.key, { qty: e.target.value })} /></Field>}
                  {owner && <Field label={t.paid_for_it}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={l.cost} onChange={(e) => set(l.key, { cost: e.target.value })} data-testid="cost" /></Field>}
                </div>
                {!l.qty && l.pack !== 'piece' && <p className="text-s14 text-dim">{n ? t.estimate_note(units(n, p.stock_unit)) : t.need_count(t[`pack_${l.pack}`].toLowerCase())}</p>}
                {each !== null && <p className="narrow text-s20 font-bold text-accent">{p.stock_unit === 'gram' ? t.cost_kilo(kes(each * 1000)) : t.cost_each(each.toFixed(1))}</p>}
                <Segmented label={t.how_ripe} value={l.ripeness} onChange={(ripeness) => set(l.key, { ripeness })} options={[{ value: 'unripe', label: t.unripe }, { value: 'ripe', label: t.ripe }, { value: 'very_ripe', label: t.very_ripe }]} />
              </div>
            </section>
          );
        })}
      </div>
      {!!fruit.length && (
        <>
          {lines.length > 0 && <H2>{t.add_more}</H2>}
          <div className="grid grid-cols-3 gap-2">
            {fruit.map((p) => { const w = plan.lines.find((x) => x.product_id === p.id); return (
              <button key={p.id} onClick={() => addLine(p)} className="press flex min-h-[96px] flex-col items-center justify-center gap-1 nm-card !rounded-panel px-1 py-2 text-center"><FruitArt k={artKey(p)} photo={p.photo} size={38} /><span className="text-s14 font-bold leading-tight">{pick(lang, p)}</span>{w && !lines.length && <span className="text-[13px] leading-tight text-accent">{t.buy_n(bought(data, w, lang))}</span>}</button>
            ); })}
          </div>
        </>
      )}
      {!!lines.length && (
        <div className="mt-6 grid gap-4">
          {owner && (
            <Field label={t.supplier} group>
              <Chips label={t.supplier} value={supplier ?? 'market'} onChange={(v) => { setSupplier(v === 'market' ? null : v); if (v === 'market' && method === 'credit') setMethod('cash'); }} options={[{ value: 'market', label: t.at_market }, ...data.suppliers.slice(0, 6).map((s) => ({ value: s.id, label: s.name }))]} />
              {newSupplier === null ? <button className="mt-1 flex min-h-[48px] items-center gap-1 text-s16 font-bold text-accent" onClick={() => setNewSupplier('')}><Plus size={18} />{t.new_supplier}</button>
                : <div className="mt-2 flex gap-2"><input className={inputCls} aria-label={t.new_supplier} autoFocus value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} /><Btn tone="plain" disabled={newSupplier.trim().length < 2} onClick={() => { let id = ''; if (act((d, a) => { const r = saveSupplier(d, a, { name: newSupplier.trim() }); id = r.id; return r.data; })) { setSupplier(id); setNewSupplier(null); } }}>{t.add}</Btn></div>}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.transport}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={transport} onChange={(e) => setTransport(e.target.value)} /></Field>
            <Field label={t.market_fees}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={fees} onChange={(e) => setFees(e.target.value)} /></Field>
          </div>
          <Segmented label={t.how_paid} value={method} onChange={setMethod} options={[{ value: 'cash', label: t.cash, icon: <Banknote size={18} /> }, { value: 'mpesa', label: t.mpesa, icon: <span className="grid h-6 place-items-center rounded bg-white px-0.5"><MpesaIcon className="h-5 w-5" /></span> }, ...(supplier ? [{ value: 'credit' as const, label: t.credit, icon: <HandCoins size={18} /> }] : [])]} />
          {method === 'credit' && owner && <Field label={t.paid_now} hint={(owed.get(supplier ?? '') ?? 0) > 0 ? t.you_owe(kes(owed.get(supplier ?? '') ?? 0)) : undefined}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh 0" value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>}
          {method !== 'mpesa' && <Switch on={box} onChange={setBox} label={t.from_box} sub={t.from_box_hint} />}
          {took && <Field label={t.box_took} hint={t.box_took_hint}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={paid} onChange={(e) => setPaid(e.target.value)} data-testid="box-took" /></Field>}
          <Btn big disabled={!ready} onClick={save} className="w-full">{owner ? `${t.save_purchase} · ${kes(goods + numOf(transport) + numOf(fees))}` : t.save_purchase}</Btn>
          {!owner && <p className="text-s14 text-dim">{t.owner_adds_price}</p>}
        </div>
      )}
      {!lines.length && !!data.purchases.length && <Recent />}
    </Page>
  );
}

/** The last purchases; the owner adds the price of the ones a seller recorded. */
function Recent() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const can = useCan();
  const [open, setOpen] = useState<string | null>(null);
  const rows = data.purchases.filter((p) => !p.deleted_at).slice(-8).reverse().sort((a, b) => Number(a.priced) - Number(b.priced));
  return (
    <>
      <H2>{t.last_purchases}</H2>
      <List>
        {rows.map((p) => {
          const ls = data.purchase_lines.filter((l) => l.purchase_id === p.id);
          return <Row key={p.id} title={ls.map((l) => `${pick(lang, data.products.find((x) => x.id === l.product_id))} ${bought(data, l, lang)}`).join(', ')} sub={`${new Date(p.bought_at).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' })} · ${data.suppliers.find((s) => s.id === p.supplier_id)?.name ?? t.at_market}`}
            value={!can('see_costs') ? undefined : p.priced ? kes(sum(ls, (l) => l.cost_kes) + p.transport_kes + p.fees_kes) : <span className="text-s14 text-ripe">{t.add_price}</span>} onClick={can('see_costs') && !p.priced ? () => setOpen(p.id) : undefined} />;
        })}
      </List>
      {open && <PriceSheet id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
function PriceSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const lines = data.purchase_lines.filter((l) => l.purchase_id === id);
  const p = data.purchases.find((x) => x.id === id)!;
  const [v, setV] = useState<Record<string, string>>(() => (lines.length === 1 && p.paid_kes ? { [lines[0]!.id]: String(p.paid_kes) } : {}));
  const [transport, setTransport] = useState(String(p.transport_kes || ''));
  return (
    <Sheet open onClose={onClose} title={t.add_price} footer={<Btn big className="w-full" disabled={!lines.every((l) => numOf(v[l.id] ?? '') > 0)} onClick={() => { if (act((d, a) => pricePurchase(d, a, id, Object.fromEntries(lines.map((l) => [l.id, numOf(v[l.id] ?? '')])), { transport_kes: numOf(transport) }), t.saved, true)) onClose(); }}>{t.save}</Btn>}>
      <div className="grid gap-3">
        {p.from_box && p.paid_kes > 0 && <p className="text-s16">{t.seller_took(data.staff.find((s) => s.id === p.staff_id)?.name ?? '', kes(p.paid_kes))}</p>}
        {lines.map((l) => <Field key={l.id} label={`${pick(lang, data.products.find((x) => x.id === l.product_id))}, ${bought(data, l, lang)}`}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={v[l.id] ?? ''} onChange={(e) => setV({ ...v, [l.id]: e.target.value })} /></Field>)}
        <Field label={t.transport}><input className={cx(inputCls, 'num')} inputMode="numeric" value={transport} onChange={(e) => setTransport(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}
