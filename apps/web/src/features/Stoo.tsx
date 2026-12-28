// Stock (section 8 item 4): every fruit as a stack of crates coloured by freshness, the batches behind it, and what can
// be done with them. Also the weekly full count and cups.
import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, CupSoda, Store, Trash2 } from 'lucide-react';
import {
  amountOf, countReceived, daysLeft, freshness, hhmm, kes, lastPackSize, learnedLife, listOf, markdownAdvice, missingIn, onHand, openBatches, productOnHand, received, recordCount, saveProduct, sum, units, velocity, type Batch, type Product,
} from '@fruit/shared';
import { useApp, useCan, useDay } from '@/lib/store';
import { pick, useBiz, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { CrateStack, FRESH_COLOR, FRESH_TONE, Ribbon } from '@/components/Fresh';
import { CupsSheet, MarkdownSheet } from '@/components/BatchSheets';
import { Btn, Card, Empty, Figure, H2, Keypad, Page, Pill, Sheet, cx, inputCls, numOf } from '@/components/ui';

/** Typed on a scale in kilos, kept in grams. */
export const toUnits = (v: string, p: Pick<Product, 'stock_unit'>) => (p.stock_unit === 'gram' ? Math.round((Number(v) || 0) * 1000) : numOf(v));

export function Stoo() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const go = useApp((s) => s.go);
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const day = useDay();
  const can = useCan();
  const [open, setOpen] = useState<string | null>(null);
  const [cups, setCups] = useState(false);
  const [count, setCount] = useState(false);
  useEffect(() => { if (intent === 'cups') { setCups(true); clearIntent(); } if (intent === 'count') { setCount(true); clearIntent(); } }, [intent]);
  const rows = useMemo(() => data.products.filter((p) => p.active).map((p) => ({ p, n: productOnHand(data, p.id), batches: openBatches(data, p.id) }))
    .sort((a, b) => Number(b.n > 0) - Number(a.n > 0) || (a.batches[0]?.sell_by ?? '9').localeCompare(b.batches[0]?.sell_by ?? '9') || a.p.sort - b.p.sort), [data]);
  const value = can('see_costs') ? sum(data.batches, (b) => (Math.max(0, onHand(data, b)) * (b.unit_cost_kes_milli ?? 0)) / 1000) : null;
  const p = data.products.find((x) => x.id === open);
  return (
    <Page title={t.tab_stoo} sub={value !== null ? t.stock_value(kes(value)) : undefined}>
      <div className="mb-5 grid auto-cols-fr grid-flow-col gap-2">
        {([[t.nunua, Store, () => go('nunua'), can('buy')], [t.upotevu, Trash2, () => go('upotevu'), can('spoil')], [t.qa_cups, CupSoda, () => setCups(true), can('cups')], [t.count, ClipboardCheck, () => setCount(true), can('count')]] as const).filter((x) => x[3]).map(([l, I, run]) => (
          <button key={l} onClick={run} className="press nm-card flex min-h-[76px] flex-col items-center justify-center gap-1.5 !rounded-panel text-[15px] font-bold"><I size={22} className="text-accent" /><span className="max-w-full truncate px-1">{l}</span></button>
        ))}
      </div>
      {!rows.length && <Empty text={t.no_products} action={can('settings') ? <Btn onClick={() => go('mipangilio', 'prices')}>{t.add_fruit}</Btn> : undefined} />}
      <div className="grid gap-2.5">
        {rows.filter((x) => x.n > 0).map(({ p, n, batches }) => {
          const first = batches[0];
          return (
            <button key={p.id} onClick={() => setOpen(p.id)} className="press nm-card flex w-full items-center gap-3 overflow-hidden !rounded-panel pr-4 text-left">
              <span className="plate grid w-[84px] shrink-0 place-items-center self-stretch"><FruitArt k={artKey(p)} photo={p.photo} size={56} /></span>
              <span className="min-w-0 flex-1 py-3">
                <span className="flex items-baseline justify-between gap-2"><span className="min-w-0 truncate text-s16 font-semibold">{pick(lang, p)}</span>{first && <span className="shrink-0 text-s14 font-medium" style={{ color: FRESH_COLOR[freshness(first, day)] }}>{lifeText(t, first, day)}</span>}</span>
                <span className="mt-0.5 flex items-end justify-between gap-3"><span className="narrow block text-s28 font-extrabold leading-8">{units(n, p.stock_unit)}</span><CrateStack d={data} batches={batches} today={day} /></span>
              </span>
            </button>
          );
        })}
      </div>
      {rows.some((x) => x.n <= 0) && (
        <>
          <H2>{t.finished}</H2>
          <div className="flex flex-wrap gap-2">{rows.filter((x) => x.n <= 0).map(({ p }) => <button key={p.id} onClick={() => setOpen(p.id)} className="nm-chip !pl-2 text-s16"><FruitArt k={artKey(p)} photo={p.photo} size={30} className="opacity-60" />{pick(lang, p)}</button>)}</div>
        </>
      )}
      <ProductSheet p={p} onClose={() => setOpen(null)} />
      <CupsSheet open={cups} onClose={() => setCups(false)} />
      <CountSheet open={count} onClose={() => setCount(false)} />
    </Page>
  );
}
const lifeText = (t: ReturnType<typeof useT>, b: Batch, day: string) => { const n = daysLeft(b, day); return n < 0 ? t.past_day : n === 0 ? t.last_day : t.days_left(n); };

function ProductSheet({ p, onClose }: { p: Product | undefined; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const go = useApp((s) => s.go);
  const day = useDay();
  const b = useBiz();
  const can = useCan();
  const [mark, setMark] = useState<Batch | null>(null);
  const [counting, setCounting] = useState<Batch | null>(null);
  const [v, setV] = useState('');
  if (!p) return null;
  const batches = openBatches(data, p.id);
  const learned = can('settings') ? learnedLife(data, p.id, b.business_day_start) : null;
  const perDay = velocity(data, p.id, day).perDay;
  return (
    <>
      <Sheet open={!mark && !counting} onClose={onClose} title={pick(lang, p)} footer={
        <div className="grid grid-cols-2 gap-2">
          {can('spoil') && <Btn tone="plain" disabled={!batches.length} onClick={() => { onClose(); go('upotevu', p.id); }}><Trash2 size={18} />{t.qa_spoiled}</Btn>}
          {can('buy') && p.kind === 'fruit' && <Btn onClick={() => { onClose(); go('nunua', p.id); }}><Store size={18} />{t.nunua}</Btn>}
        </div>}>
        {!batches.length && <p className="text-s16 text-dim">{t.none_left}</p>}
        <div className="grid gap-3">
          {batches.map((x) => (
            <div key={x.id} className="nm-card p-4">
              <div className="flex items-baseline justify-between gap-3"><span className="narrow text-s28 font-extrabold">{units(onHand(data, x), p.stock_unit)}</span><Pill tone={FRESH_TONE[freshness(x, day)]}>{lifeText(t, x, day)}</Pill></div>
              <p className="text-s14 text-dim">{t.came(new Date(x.received_at).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' }))} {hhmm(x.received_at)}{x.grade ? ` · ${t.grade} ${x.grade}` : ''}{can('see_costs') && x.unit_cost_kes_milli ? ` · ${p.stock_unit === 'gram' ? t.cost_kilo(kes(x.unit_cost_kes_milli)) : t.cost_each((x.unit_cost_kes_milli / 1000).toFixed(1))}` : ''}</p>
              <Ribbon batch={x} today={day} life={p.life_days || 1} className="mt-2" />
              {x.estimated && <p className="mt-2 text-s14 text-ripe">{t.estimated_hint(units(received(data, x), p.stock_unit))}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {x.estimated && can('count') && <Btn tone="plain" onClick={() => setCounting(x)}>{t.count_it}</Btn>}
                {can('markdown') && <Btn tone="plain" onClick={() => setMark(x)}>{x.markdown_unit_kes_milli ? t.marked_down_change : t.mark_down}</Btn>}
              </div>
            </div>
          ))}
        </div>
        {perDay > 0 && <p className="mt-4 text-s14 text-dim">{t.sells_per_day(units(Math.round(perDay), p.stock_unit))}{lastPackSize(data, p.id, 'crate') ? ` ${t.crate_holds(lastPackSize(data, p.id, 'crate')!)}` : ''}</p>}
        {learned !== null && learned !== p.life_days && (
          <Card className="mt-4"><p className="text-s16">{t.learned_life(pick(lang, p), learned, p.life_days)}</p><Btn tone="plain" className="mt-3" onClick={() => act((d, a) => saveProduct(d, a, { id: p.id, life_days: learned }).data, t.saved)}>{t.use_days(learned)}</Btn></Card>
        )}
      </Sheet>
      <MarkdownSheet batch={mark} advice={mark ? markdownAdvice(data, mark, day, perDay, b.settings.markdown_step_pct) : null} onClose={() => setMark(null)} />
      {counting && (
        <Sheet open onClose={() => { setCounting(null); setV(''); }} title={t.count_batch_title(pick(lang, p))} footer={<Btn big className="w-full" disabled={!toUnits(v, p)} onClick={() => { if (act((d, a) => countReceived(d, a, counting.id, toUnits(v, p)), t.counted_ok)) { setCounting(null); setV(''); } }}>{t.save}</Btn>}>
          <p className="text-s16 text-dim">{t.count_batch_hint}</p>
          <Figure value={v} unit={p.stock_unit === 'gram' ? 'kg' : undefined} /><Keypad value={v} onChange={setV} dot={p.stock_unit === 'gram'} max={5} />
        </Sheet>
      )}
    </>
  );
}

/** The full count (7.5): what is really there, for every fruit with stock, dearest first. */
export function CountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const can = useCan();
  const [v, setV] = useState<Record<string, string>>({});
  if (!open) return null;
  const rows = countable(data);
  const lines = rows.filter((r) => (v[r.p.id] ?? '') !== '').map((r) => ({ product_id: r.p.id, counted: toUnits(v[r.p.id] as string, r.p) }));
  const save = () => {
    let msg = '';
    let gone = '';
    if (act((d, a) => {
      const r = recordCount(d, a, lines);
      const c = r.data.stock_counts[r.data.stock_counts.length - 1]!;
      const more = listOf(c.lines.filter((l) => l.counted > l.expected).map((l) => amountOf(d.products.find((p) => p.id === l.product_id)!, l.counted - l.expected, lang)), lang);
      gone = missingIn(d, c, lang);
      msg = [gone && `${t.count_missing(gone, can('see_costs') && r.missing_kes ? kes(r.missing_kes) : '')}.`, more && t.count_extra(more)].filter(Boolean).join(' ') || t.count_good;
      return r.data;
    })) { toast(msg, gone ? 'warn' : 'ok'); setV({}); onClose(); }
  };
  return (
    <Sheet open onClose={onClose} title={t.count_title} footer={<Btn big className="w-full" disabled={!lines.length} onClick={save}>{t.save_count(lines.length)}</Btn>}>
      <p className="mb-3 text-s16 text-dim">{t.count_hint}</p>
      <CountRows rows={rows} v={v} setV={setV} lang={lang} />
    </Sheet>
  );
}
export function countable(data: ReturnType<typeof useApp.getState>['data']) {
  return data.products.filter((p) => p.active && p.kind === 'fruit').map((p) => ({ p, n: productOnHand(data, p.id), value: sum(openBatches(data, p.id), (b) => onHand(data, b) * (b.unit_cost_kes_milli ?? 1000)) })).filter((r) => r.n > 0).sort((a, b) => b.value - a.value);
}
export function CountRows({ rows, v, setV, lang }: { rows: ReturnType<typeof countable>; v: Record<string, string>; setV: (v: Record<string, string>) => void; lang: 'en' | 'sw' }) {
  const t = useT();
  return (
    <div className="grid gap-2">
      {rows.map(({ p }) => (
        <label key={p.id} className="flex min-h-[56px] items-center gap-3">
          <FruitArt k={artKey(p)} photo={p.photo} size={44} />
          <span className="min-w-0 flex-1 text-s16 font-semibold">{pick(lang, p)}{p.stock_unit === 'gram' && <span className="text-dim"> ({t.kilos})</span>}</span>
          <input className={cx(inputCls, 'num !w-24 text-right text-s20 font-bold')} inputMode="decimal" value={v[p.id] ?? ''} onChange={(e) => setV({ ...v, [p.id]: e.target.value.replace(/[^\d.]/g, '') })} aria-label={`${t.count}: ${pick(lang, p)}`} />
        </label>
      ))}
    </div>
  );
}
