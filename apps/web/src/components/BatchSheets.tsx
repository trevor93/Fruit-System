// What can be done with a batch or a cup, from Today and from Stock: mark down, make cups.
import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { biz, cupFruit, kes, makeCups, markDown, onHand, productOnHand, unitPriceMilli, units, type Batch, type MarkdownAdvice, type PriceItem } from '@fruit/shared';
import { useApp, useDay } from '@/lib/store';
import { pick, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { Btn, Chips, Field, Figure, Keypad, Sheet, Stepper, numOf } from './ui';

const nice = (n: number) => Math.max(5, Math.round(n / 5) * 5);
/** Mark a batch down: "5 for KSh 150". Below cost needs a second yes from the owner (7.4). */
export function MarkdownSheet({ batch, advice, onClose }: { batch: Batch | null; advice?: MarkdownAdvice | null; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const p = data.products.find((x) => x.id === batch?.product_id);
  // The price is said the way it is counted: a heap or a piece, or a kilo of fruit kept by weight.
  const items = data.price_items.filter((i) => i.product_id === p?.id && i.active);
  const item = items.find((i) => i.kind === (p?.stock_unit === 'gram' ? 'weight' : 'heap'));
  const [qty, setQty] = useState<number | null>(null);
  const [price, setPrice] = useState<string | null>(null);
  if (!batch || !p) return null;
  const q = qty ?? item?.qty ?? (p.stock_unit === 'gram' ? 1000 : 1);
  const unit = advice?.unit_milli ?? (unitPriceMilli(data, p.id) ?? 0) * (1 - biz(data).settings.markdown_step_pct / 100);
  const value = price ?? String(nice((unit * q) / 1000));
  const cost = batch.unit_cost_kes_milli ? (batch.unit_cost_kes_milli * q) / 1000 : null;
  const below = cost !== null && numOf(value) < Math.floor(cost);
  const close = () => { setQty(null); setPrice(null); onClose(); };
  return (
    <Sheet open onClose={close} title={t.markdown_title(pick(lang, p))} footer={
      <div className="grid grid-cols-2 gap-2">
        {batch.markdown_unit_kes_milli ? <Btn tone="plain" onClick={() => { if (act((d, a) => markDown(d, a, batch.id, null), t.markdown_off_done, true)) close(); }}>{t.markdown_off}</Btn> : <Btn tone="plain" onClick={close}>{t.cancel}</Btn>}
        <Btn disabled={!numOf(value)} onClick={() => { if (act((d, a) => markDown(d, a, batch.id, Math.round((numOf(value) * 1000) / q), below), t.markdown_done, true)) close(); }}>{below ? t.sell_below_cost : t.mark_down}</Btn>
      </div>}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-3"><FruitArt k={artKey(p)} photo={p.photo} size={44} /><span className="text-s16 text-dim">{t.left_in_batch(units(onHand(data, batch), p.stock_unit))}</span></span>
        {p.stock_unit === 'piece' && <Stepper label={t.how_many} value={q} min={1} max={30} onChange={(n) => { setQty(n); setPrice(null); }} />}
      </div>
      <div className="mt-4"><Figure value={value} pre={t.n_for(units(q, p.stock_unit))} unit="" hint={cost !== null ? <span className={below ? 'inline-flex items-center gap-1 font-bold text-rot' : ''}>{below && <AlertTriangle size={14} />}{t.cost_is(kes(cost))}</span> : undefined} /></div>
      <Keypad value={price ?? ''} onChange={setPrice} max={5} />
    </Sheet>
  );
}

/** "We made 20 cups": draws the recipe from stock (7.6). */
export function CupsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const items = data.price_items.filter((i) => i.active && (i.kind === 'cup' || i.kind === 'juice'));
  const [id, setId] = useState<string | null>(null);
  const [n, setN] = useState('');
  const item = items.find((i) => i.id === id) ?? (items.length === 1 ? items[0] : undefined);
  const day = useDay();
  const fruit = item && numOf(n) > 0 ? cupFruit(data, item, numOf(n), day) : [];
  const close = () => { setN(''); setId(null); onClose(); };
  const name = (i: PriceItem) => pick(lang, data.products.find((p) => p.id === i.product_id)) || i.label;
  return (
    <Sheet open={open} onClose={close} title={t.cups_title} footer={items.length ? <Btn big className="w-full" disabled={!item || !numOf(n)} onClick={() => { if (item && act((d, a) => makeCups(d, a, item.id, numOf(n)).data, t.cups_done(numOf(n)), true)) close(); }}>{t.cups_save}</Btn> : undefined}>
      {!items.length ? <p className="text-s16 text-dim">{t.cups_none}</p> : (
        <div className="grid gap-4">
          <Field label={t.which_cup} group><Chips label={t.which_cup} value={item?.id ?? null} onChange={setId} options={items.map((i) => ({ value: i.id, label: name(i) }))} /></Field>
          {biz(data).settings.food_prompts && <p className="rounded-xl bg-sunk p-3 text-s14">{t.food_prompt}</p>}
          <Figure value={n} unit={t.cups_unit} hint={fruit.some((l) => l.qty) ? t.uses(fruit.filter((l) => l.qty).map((l) => { const p = data.products.find((x) => x.id === l.product_id); return `${pick(lang, p)} ${units(l.qty, p?.stock_unit ?? 'piece')}`; }).join(', ')) : undefined} />
          <Keypad value={n} onChange={setN} max={4} />
        </div>
      )}
    </Sheet>
  );
}
/** Cups on the counter now. */
export function useCups() {
  const data = useApp((s) => s.data);
  const day = useDay();
  return useMemo(() => data.products.filter((p) => p.kind !== 'fruit' && p.active).map((p) => ({ p, n: productOnHand(data, p.id) })).filter((x) => x.n > 0), [data, day]);
}
