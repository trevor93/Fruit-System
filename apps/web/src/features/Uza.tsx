// Sell (section 8 item 2). A tap on a tile adds it to the customer's basket; one tap on the orange button records the
// sale, cash unless changed. Kilo tiles open the scale keypad. Busy mode counts taps and records them together.
import { useMemo, useRef, useState } from 'react';
import { Banknote, Check, Clock, HandCoins, Minus, Split as SplitIcon, Undo2, X } from 'lucide-react';
import {
  balances, canUndo, creditCheck, freshness, hhmm, kes, lifeLeft, liveSales, openBatches, priceLine, productOnHand, recordSale, sum, voidSale, weight,
  type Batch, type PayMethod, type PriceItem, type Product, type Sale, type SaleItem,
} from '@fruit/shared';
import { useApp, useDay, useUser } from '@/lib/store';
import { useBar } from '@/lib/bar';
import { ding, haptic } from '@/lib/feedback';
import { pick, useBiz, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { MpesaIcon } from '@/components/ServiceIcons';
import { CustomerPicker } from '@/components/CustomerPicker';
import { Ribbon, FRESH_TONE } from '@/components/Fresh';
import { kindLabel } from './Onboarding';
import { Btn, Empty, Field, Figure, H2, Keypad, List, Page, Pill, Segmented, Sheet, cx, inputCls, numOf } from '@/components/ui';

interface Tile { key: string; item: PriceItem; product: Product | undefined; batch: Batch | null; price: number; down: boolean; left: number | null }
type Basket = Map<string, SaleItem & { tile: Tile }>;

export function Uza() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const go = useApp((s) => s.go);
  const day = useDay();
  const b = useBiz();
  const user = useUser();
  const now = useApp((s) => s.now);
  const [basket, setBasket] = useState<Basket>(new Map());
  const [method, setMethod] = useState<PayMethod | 'split'>('cash');
  const [busy, setBusy] = useState(false);
  const [scale, setScale] = useState<Tile | null>(null);
  const [many, setMany] = useState<Tile | null>(null);
  const [pay, setPay] = useState(false);
  const [voiding, setVoiding] = useState<Sale | null>(null);
  const held = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPress = useRef(false);

  const tiles = useMemo<Tile[]>(() => {
    const live = data.price_items.filter((i) => i.active && i.kind !== 'platter').map((item) => ({ item, product: data.products.find((p) => p.id === item.product_id) })).filter((x) => !x.product || x.product.active);
    const down: Tile[] = [];
    const normal: Tile[] = [];
    for (const { item, product } of live) {
      const open = product ? openBatches(data, product.id, item.grade) : [];
      const marked = open.filter((x) => x.markdown_unit_kes_milli);
      const first = open.find((x) => !x.markdown_unit_kes_milli) ?? null;
      normal.push({ key: item.id, item, product, batch: first ?? marked[0] ?? null, price: item.price_kes, down: false, left: product ? productOnHand(data, product.id) : null });
      if (marked[0] && item.kind !== 'piece') down.push({ key: `${item.id}:${marked[0].id}`, item, product, batch: marked[0], price: priceLine(data, { price_item_id: item.id, batch_id: marked[0].id }).unit_price_kes, down: true, left: null });
    }
    // What sells most this week comes first, sold-out items last.
    const week = new Map<string, number>();
    for (const l of data.sale_lines.slice(-600)) if (l.price_item_id) week.set(l.price_item_id, (week.get(l.price_item_id) ?? 0) + l.qty_items);
    normal.sort((x, y) => Number((y.left ?? 1) > 0) - Number((x.left ?? 1) > 0) || (week.get(y.item.id) ?? 0) - (week.get(x.item.id) ?? 0) || x.item.sort - y.item.sort);
    return [...down, ...normal];
  }, [data.price_items, data.products, data.batches, data.stock_moves, data.sale_lines]);

  const items = [...basket.values()];
  const total = sum(items, (i) => priceLine(data, i).line_kes);
  const count = sum(items, (i) => i.qty ?? 1);
  useBar(items.length ? 146 : 0, true);

  const put = (tile: Tile, qty: number) => { const m = new Map(basket); if (qty > 0) m.set(tile.key, { price_item_id: tile.item.id, batch_id: tile.down ? tile.batch?.id : null, qty, tile }); else m.delete(tile.key); setBasket(m); };
  const tap = (tile: Tile) => {
    if (longPress.current) { longPress.current = false; return; }
    if (tile.item.kind === 'weight') { setScale(tile); return; }
    haptic();
    put(tile, (basket.get(tile.key)?.qty ?? 0) + 1);
  };
  const save = (x: SaveInput) => {
    let sale: Sale | null = null;
    const ok = act((d, a) => { const r = recordSale(d, a, { ...x, busy, items: items.map(({ tile: _t, ...i }) => i) }); sale = r.sale; return r.data; });
    if (!ok || !sale) return false;
    const s = sale as Sale;
    if (b.settings.sound) ding();
    haptic();
    toast(s.mpesa_status === 'pending' ? t.sold_waiting(kes(s.amount_kes)) : t.sold(kes(s.amount_kes)), s.mpesa_status === 'pending' ? 'warn' : 'ok', () => act((d, a) => voidSale(d, a, s.id, 'undo'), t.undone));
    setBasket(new Map());
    setMethod('cash');
    setPay(false);
    return true;
  };
  const charge = () => (method === 'credit' || method === 'split' ? setPay(true) : save({ method }));
  const last = useMemo(() => liveSales(data.sales).filter((s) => !s.order_id && (user?.role === 'owner' || s.staff_id === user?.id)).slice(-5).reverse(), [data.sales, user]);
  const start = b.business_day_start;

  return (
    <Page title={t.tab_uza} right={<button role="switch" aria-checked={busy} aria-label={t.busy} onClick={() => setBusy(!busy)} className={cx('nm-btn nm-btn-touch px-4 text-[15px]', busy ? 'nm-btn-primary' : 'nm-btn-outline')}>{t.busy}</button>}>
      {busy && <p className="mb-3 text-s14 text-dim">{t.busy_hint}</p>}
      {!tiles.length && <Empty text={t.no_prices} action={user?.role === 'owner' ? <Btn onClick={() => go('mipangilio', 'prices')}>{t.add_prices}</Btn> : undefined} />}
      <div className="grid grid-cols-2 gap-2.5" data-testid="tiles">
        {tiles.map((x) => {
          const inBasket = basket.get(x.key);
          const out = x.left !== null && x.left <= 0;
          const life = x.batch ? lifeLeft(x.batch, day, start) : 0;
          return (
            <div key={x.key} className={cx('nm-card relative overflow-hidden !rounded-panel transition-[border-color,box-shadow] duration-200', inBasket ? '!border-orange shadow-[0_0_0_1px_var(--accent)]' : x.down && '!border-ripe')}>
              <button onClick={() => tap(x)} data-tile={x.item.label}
                onPointerDown={() => { longPress.current = false; held.current = setTimeout(() => { if (x.item.kind !== 'weight') { longPress.current = true; haptic(); setMany(x); } }, 480); }}
                onPointerUp={() => held.current && clearTimeout(held.current)} onPointerLeave={() => held.current && clearTimeout(held.current)} onContextMenu={(e) => e.preventDefault()}
                className={'press flex w-full select-none flex-col text-left'}>
                <span className="plate relative grid h-[88px] w-full place-items-center">
                  <FruitArt k={artKey(x.product ?? { key: null, kind: 'other' }, x.item.kind)} photo={x.product?.photo} size={66} className={cx('transition-transform duration-200', inBasket ? 'scale-110' : out && 'opacity-40 grayscale')} />
                  {inBasket ? <span className="num absolute right-2 top-2 grid h-9 min-w-9 place-items-center rounded-full bg-orange px-2.5 text-s20 font-extrabold text-black shadow-2">{inBasket.grams ? weight(inBasket.grams) : inBasket.qty}</span>
                    : x.down ? <Pill tone={x.batch ? FRESH_TONE[freshness(x.batch, day)] : 'ripe'} className="absolute left-2 top-2">{t.marked_down}</Pill> : out ? <Pill className="absolute left-2 top-2">{t.finished}</Pill> : null}
                </span>
                <span className="flex w-full flex-1 flex-col px-3 pb-3">
                  <span className="block truncate text-s16 font-semibold leading-5">{x.product ? pick(lang, x.product) : x.item.label}</span>
                  <span className="block truncate text-s14 text-dim">{x.item.kind === 'weight' ? t.per_kilo.trim() : kindLabel(t, x.item.kind, x.item.qty)}</span>
                  <span className={cx('narrow mt-1 block text-s28 font-extrabold leading-8', out && !inBasket && 'text-dim')}><span className="mr-1 text-s14 font-medium text-dim">KSh</span>{x.price}</span>
                  <Ribbon batch={x.batch} today={day} life={(x.product?.life_days ?? 1) || life || 1} className="mt-2.5" />
                </span>
              </button>
              {inBasket && <button aria-label={t.take_one(x.item.label)} onClick={() => put(x, x.item.kind === 'weight' ? 0 : (inBasket.qty ?? 1) - 1)} className="press absolute left-1 top-1 grid h-12 w-12 place-items-center"><span className="grid h-8 w-8 place-items-center rounded-full border border-edge bg-surface">{x.item.kind === 'weight' ? <X size={18} /> : <Minus size={18} />}</span></button>}
            </div>
          );
        })}
      </div>

      {!!last.length && (
        <>
          <H2>{t.last_sales}</H2>
          <List>
            {last.map((s) => (
              <div key={s.id} className="flex min-h-[64px] items-center gap-3 py-2">
                {s.mpesa_status === 'pending' ? <span className="nm-disc nm-tone-warning h-10 w-10"><Clock size={19} /></span> : s.method === 'mpesa' ? <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white"><MpesaIcon className="h-6 w-6" /></span> : <span className="nm-disc nm-tone-success h-10 w-10"><Check size={19} strokeWidth={2.6} /></span>}
                <span className="min-w-0 flex-1"><span className="narrow block text-s20 font-bold">{kes(s.amount_kes)}</span><span className="block truncate text-s14 text-dim">{hhmm(s.created_at)} · {data.sale_lines.filter((l) => l.sale_id === s.id).map((l) => (l.qty_items > 1 ? `${l.qty_items} × ` : '') + l.label).join(', ')}</span></span>
                {user && canUndo(user.role, s.staff_id, user.id, s.created_at, now) && <button onClick={() => (user.role === 'owner' && now - Date.parse(s.created_at) > 120_000 ? setVoiding(s) : act((d, a) => voidSale(d, a, s.id, 'undo'), t.undone))} aria-label={t.undo_sale(kes(s.amount_kes))} className="press grid h-12 w-12 shrink-0 place-items-center rounded-full border border-rule"><Undo2 size={20} /></button>}
              </div>
            ))}
          </List>
        </>
      )}

      {!!items.length && (
        <div className="above-tabs sheet-in no-print fixed inset-x-0 z-40 rounded-t-sheet border-t border-rule bg-[var(--surface-2)] px-3 pb-3 pt-3 shadow-3" data-testid="basket">
          <div className="mx-auto max-w-[520px]">
            <Segmented label={t.how_paid} value={method} onChange={setMethod} options={[
              { value: 'cash', label: t.cash, icon: <Banknote size={18} className="max-[379px]:hidden" /> }, { value: 'mpesa', label: t.mpesa, icon: <span className="grid h-6 place-items-center rounded bg-white px-0.5"><MpesaIcon className="h-5 w-5" /></span> },
              { value: 'credit', label: t.credit, icon: <HandCoins size={18} className="max-[379px]:hidden" /> }, { value: 'split', label: t.split, icon: <SplitIcon size={18} className="max-[379px]:hidden" /> }]} />
            <div className="mt-2.5 grid grid-cols-[60px_minmax(0,1fr)] gap-2">
              <button aria-label={t.clear_basket} onClick={() => setBasket(new Map())} className="press grid h-[60px] place-items-center rounded-full border border-rule text-dim"><X size={22} /></button>
              <button onClick={charge} data-testid="charge" className="press flex h-[60px] items-center justify-between gap-2 rounded-full bg-orange px-6 text-black shadow-2"><span className="text-s20 font-bold">{busy ? t.record_n(count) : t.record}</span><span className="narrow text-s28 font-extrabold">{kes(total)}</span></button>
            </div>
          </div>
        </div>
      )}

      <ScaleSheet tile={scale} onClose={() => setScale(null)} onAdd={(x, i) => { const m = new Map(basket); m.set(x.key, { price_item_id: x.item.id, batch_id: x.down ? x.batch?.id : null, ...i, tile: x }); setBasket(m); setScale(null); }} />
      <ManySheet tile={many} now={basket.get(many?.key ?? '')?.qty ?? 0} onClose={() => setMany(null)} onSet={(n) => { if (many) put(many, n); setMany(null); }} />
      <PaySheet open={pay} method={method} total={total} onClose={() => setPay(false)} onSave={save} />
      <VoidSheet sale={voiding} onClose={() => setVoiding(null)} />
    </Page>
  );
}

export function tileName(t: ReturnType<typeof useT>, x: { item: PriceItem; product?: Product }, lang: 'en' | 'sw'): string {
  const n = x.product ? pick(lang, x.product) : x.item.label;
  return x.item.kind === 'heap' ? t.tile_heap(n, x.item.qty) : x.item.kind === 'crate' ? t.tile_crate(n) : x.product ? n : x.item.label;
}

/** The scale keypad (7.1): the weight the scale shows, or the money the customer wants to spend. */
function ScaleSheet({ tile, onClose, onAdd }: { tile: Tile | null; onClose: () => void; onAdd: (t: Tile, i: { grams?: number; money?: number }) => void }) {
  const t = useT();
  const data = useApp((s) => s.data);
  const lang = useApp((s) => s.lang);
  const [mode, setMode] = useState<'kg' | 'money'>('kg');
  const [v, setV] = useState('');
  if (!tile) return null;
  const n = Number(v) || 0;
  const input = mode === 'kg' ? { grams: Math.round(n * 1000) } : { money: Math.round(n) };
  let line: ReturnType<typeof priceLine> | null = null;
  try { line = n > 0 ? priceLine(data, { price_item_id: tile.item.id, batch_id: tile.down ? tile.batch?.id : null, ...input }) : null; } catch { line = null; }
  const close = () => { setV(''); onClose(); };
  return (
    <Sheet open onClose={close} title={pick(lang, tile.product)} footer={<Btn big className="w-full" disabled={!line} onClick={() => { onAdd(tile, input); setV(''); }}>{line ? `${t.add} · ${weight(line.grams ?? 0)} · ${kes(line.line_kes)}` : t.add}</Btn>}>
      <Segmented label={t.scale} value={mode} onChange={(m) => { setMode(m); setV(''); }} options={[{ value: 'kg', label: t.by_weight }, { value: 'money', label: t.by_money }]} className="mb-4" />
      {mode === 'kg' && <div className="mb-3 grid grid-cols-4 gap-2">{[['¼', '0.25'], ['½', '0.5'], ['1', '1'], ['2', '2']].map(([l, x]) => <button key={x} onClick={() => setV(x!)} className="nm-chip justify-center !px-0 text-s16">{l} kg</button>)}</div>}
      <Figure value={v} pre={mode === 'money' ? 'KSh' : undefined} unit={mode === 'kg' ? 'kg' : undefined} hint={line ? (mode === 'kg' ? kes(line.line_kes) : weight(line.grams ?? 0)) : `${kes(tile.price)}${t.per_kilo}`} />
      <Keypad value={v} onChange={setV} dot={mode === 'kg'} max={5} />
    </Sheet>
  );
}
function ManySheet({ tile, now, onClose, onSet }: { tile: Tile | null; now: number; onClose: () => void; onSet: (n: number) => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const [v, setV] = useState('');
  if (!tile) return null;
  const n = numOf(v) || now;
  return <Sheet open onClose={() => { setV(''); onClose(); }} title={tileName(t, tile, lang)} footer={<Btn big className="w-full" disabled={!n} onClick={() => { onSet(n); setV(''); }}>{t.set_to(n)} · {kes(n * tile.price)}</Btn>}><Figure value={v || String(now)} /><Keypad value={v} onChange={setV} max={3} /></Sheet>;
}

type SaveInput = { method: PayMethod | 'split'; customer_id?: string | null; split?: { cash: number; mpesa: number; credit: number }; allowOverLimit?: boolean };
function PaySheet({ open, method, total, onClose, onSave }: { open: boolean; method: PayMethod | 'split'; total: number; onClose: () => void; onSave: (x: SaveInput) => boolean }) {
  const t = useT();
  const data = useApp((s) => s.data);
  const [customer, setCustomer] = useState<string | null>(null);
  const [cash, setCash] = useState('');
  const [mpesa, setMpesa] = useState('');
  const [over, setOver] = useState<string | null>(null);
  const credit = method === 'credit' ? total : Math.max(0, total - numOf(cash) - numOf(mpesa));
  const needs = credit > 0;
  const submit = () => {
    // Over the customer's limit is a warning the seller answers, not a wall (7.8).
    const c = needs ? data.customers.find((x) => x.id === customer) : undefined;
    const r = c && creditCheck(balances(data.credit_ledger).get(c.id) ?? 0, credit, c.credit_limit_kes);
    if (c && r && !r.ok && !over) { setOver(t.over_limit(c.name, kes(r.over))); return; }
    if (onSave({ method, customer_id: needs ? customer : null, allowOverLimit: !!over, ...(method === 'split' ? { split: { cash: numOf(cash), mpesa: numOf(mpesa), credit } } : {}) })) { setCustomer(null); setCash(''); setMpesa(''); setOver(null); }
  };
  return (
    <Sheet open={open} onClose={() => { setOver(null); onClose(); }} title={`${method === 'credit' ? t.sell_on_credit : t.split_title} · ${kes(total)}`} footer={
      <>{over && <p className="mb-2 text-s16 font-bold text-ripe" role="alert">{over}</p>}<Btn big className="w-full" disabled={(needs && !customer) || numOf(cash) + numOf(mpesa) > total} onClick={submit}>{over ? t.sell_anyway : t.record}</Btn></>}>
      <div className="grid gap-4">
        {method === 'split' && (
          <div className="grid grid-cols-3 gap-2">
            <Field label={t.cash}><input className={cx(inputCls, 'num')} inputMode="numeric" value={cash} onChange={(e) => setCash(e.target.value)} /></Field>
            <Field label={t.mpesa}><input className={cx(inputCls, 'num')} inputMode="numeric" value={mpesa} onChange={(e) => setMpesa(e.target.value)} /></Field>
            <Field label={t.credit} group><div className="narrow flex min-h-[48px] items-center text-s20 font-bold">{credit}</div></Field>
          </div>
        )}
        {needs && <Field label={t.customer} group><CustomerPicker value={customer} onPick={(id) => { setCustomer(id); setOver(null); }} /></Field>}
      </div>
    </Sheet>
  );
}
function VoidSheet({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const t = useT();
  const act = useApp((s) => s.act);
  const [why, setWhy] = useState('');
  if (!sale) return null;
  return <Sheet open onClose={onClose} title={t.void_title(kes(sale.amount_kes))} footer={<Btn tone="danger" big className="w-full" disabled={why.trim().length < 3} onClick={() => { if (act((d, a) => voidSale(d, a, sale.id, why.trim()), t.undone)) { setWhy(''); onClose(); } }}>{t.void_sale}</Btn>}><Field label={t.reason}><input className={inputCls} value={why} onChange={(e) => setWhy(e.target.value)} autoFocus /></Field></Sheet>;
}
