// Spoiled (section 8 item 5): fruit, how many, why. The shillings lost show at once. Below, this week by fruit.
import { useEffect, useMemo, useState } from 'react';
import { Camera, HeartHandshake, Utensils } from 'lucide-react';
import { kes, onHand, openBatches, productOnHand, periodDays, recordSpoilage, report, SPOIL_REASONS, units, type SpoilReason } from '@fruit/shared';
import { useApp, useCan, useDay } from '@/lib/store';
import { pick, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { pickPhoto } from '@/lib/photo';
import { toUnits } from './Stoo';
import { Btn, Chips, Empty, Field, Figure, H2, Keypad, List, Page, Row, Sheet, cx } from '@/components/ui';

type Why = SpoilReason | 'own_use' | 'give';
export function Upotevu() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const day = useDay();
  const can = useCan();
  const costs = can('see_costs');
  const [id, setId] = useState<string | null>(null);
  const [v, setV] = useState('');
  const [why, setWhy] = useState<Why>('imeoza');
  const [photo, setPhoto] = useState<string | null>(null);
  const [batch, setBatch] = useState<string | null>(null);
  useEffect(() => { if (intent) { setId(intent); clearIntent(); } }, [intent]);
  const p = data.products.find((x) => x.id === id);
  const stock = data.products.filter((x) => x.active).map((x) => ({ x, n: productOnHand(data, x.id) })).filter((r) => r.n > 0);
  const week = useMemo(() => { const w = periodDays('week', day); return report(data, w.from, w.to); }, [data, day]);
  const lost = week.products.filter((x) => x.spoiled > 0).sort((a, b) => b.spoiled_kes - a.spoiled_kes || b.spoiled - a.spoiled);
  const n = p ? toUnits(v, p) : 0;
  const batches = p ? openBatches(data, p.id) : [];
  const close = () => { setId(null); setV(''); setPhoto(null); setWhy('imeoza'); setBatch(null); };
  const save = () => {
    if (!p) return;
    let msg = '';
    const kind = why === 'own_use' || why === 'give' ? why : 'spoil';
    if (act((d, a) => { const r = recordSpoilage(d, a, { product_id: p.id, qty: n, reason: why, kind, photo, batch_id: batch }); msg = `${pick(lang, p)} ${units(n, p.stock_unit)}${costs && r.lost_kes ? ` · ${t.lost(kes(r.lost_kes))}` : ` · ${t.saved.toLowerCase()}`}`; return r.data; })) { toast(msg, 'warn', () => { void import('@fruit/shared').then(({ undoLast }) => act((d, a) => undoLast(d, a).data, t.undone)); }); close(); }
  };
  return (
    <Page title={t.upotevu} back sub={t.spoil_hint}>
      {!stock.length ? <Empty text={t.none_in_stock} /> : (
        <div className="grid grid-cols-3 gap-2">
          {stock.map(({ x, n }) => <button key={x.id} onClick={() => setId(x.id)} className="press flex min-h-[104px] flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-1 py-2 text-center"><FruitArt k={artKey(x)} photo={x.photo} size={40} /><span className="text-s14 font-bold leading-tight">{pick(lang, x)}</span><span className="num text-s14 text-dim">{units(n, x.stock_unit)}</span></button>)}
        </div>
      )}
      <H2 right={costs && week.spoiled_kes > 0 ? <span className="narrow text-s20 font-bold text-rot">{kes(week.spoiled_kes)}</span> : undefined}>{t.this_week}</H2>
      {!lost.length ? <p className="text-s16 text-dim">{t.nothing_spoiled}</p> : <List>{lost.map((x) => { const q = data.products.find((y) => y.id === x.product_id)!; return <Row key={x.product_id} icon={<FruitArt k={artKey(q)} photo={q.photo} size={34} />} title={pick(lang, q)} sub={t.spoiled_of(units(x.spoiled, q.stock_unit), Math.round(x.spoil_pct))} value={costs ? kes(x.spoiled_kes) : undefined} tone="rot" />; })}</List>}
      {week.markdown_saved > 0 && costs && <p className="mt-3 text-s16 text-leaf">{t.markdown_saved(kes(week.markdown_saved))}</p>}
      {p && (
        <Sheet open onClose={close} title={t.how_many_spoiled(pick(lang, p))} footer={<Btn big className="w-full" disabled={!n} onClick={save}>{t.save}</Btn>}>
          <Chips label={t.reason} value={why} onChange={setWhy} options={[...SPOIL_REASONS.map((r) => ({ value: r as Why, label: t[r] })), { value: 'own_use', label: t.own_use, icon: <Utensils size={16} /> }, { value: 'give', label: t.gave, icon: <HeartHandshake size={16} /> }]} />
          <div className="mt-4"><Figure value={v} unit={p.stock_unit === 'gram' ? 'kg' : undefined} hint={t.of_left(units(productOnHand(data, p.id), p.stock_unit))} /></div>
          <Keypad value={v} onChange={setV} dot={p.stock_unit === 'gram'} max={5} />
          {batches.length > 1 && <Field label={t.which_batch} group className="mt-4"><Chips label={t.which_batch} value={batch ?? 'old'} onChange={(x) => setBatch(x === 'old' ? null : x)} options={[{ value: 'old', label: t.oldest_first }, ...batches.slice(1).map((b) => ({ value: b.id, label: `${new Date(b.received_at).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { weekday: 'short', day: 'numeric' })} (${units(onHand(data, b), p.stock_unit)})` }))]} /></Field>}
          <label className={cx('press mt-4 flex min-h-[48px] cursor-pointer items-center gap-2 text-s16 font-semibold', photo ? 'text-leaf' : 'text-accent')}><Camera size={20} />{photo ? t.photo_added : t.add_photo}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickPhoto(f, 640).then(setPhoto).catch(() => toast(t.photo_bad, 'err')); }} /></label>
        </Sheet>
      )}
    </Page>
  );
}
