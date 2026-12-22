// Close the day (section 8 item 6): fruit, cups, cash, done. One question at a time; it ends with the evening summary
// and tomorrow's buying list.
import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, TriangleAlert } from 'lucide-react';
import { addDays, brief, buyingPlan, closeDay, countDenominations, dayMoney, DENOMINATIONS, expectedCash, kes, packs, type FruitData } from '@fruit/shared';
import { useApp, useCan, useDay, useUser } from '@/lib/store';
import { pick, useBiz, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { useCups } from '@/components/BatchSheets';
import { MpesaIcon } from '@/components/ServiceIcons';
import { Btn, Card, Field, H2, List, Page, Row, Segmented, cx, inputCls, numOf } from '@/components/ui';
import { CountRows, countable, toUnits } from './Stoo';

type Step = 'count' | 'cups' | 'cash' | 'done';
export function Funga() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const go = useApp((s) => s.go);
  const day = useDay();
  const user = useUser()!;
  const can = useCan();
  const b = useBiz();
  const cups = useCups();
  // Every day the five fruits worth most; the rest once a week from Stock (7.5).
  const rows = useMemo(() => (can('count') ? countable(data).slice(0, 5) : []), [day]);
  const steps: Step[] = [...(rows.length ? ['count' as const] : []), ...(cups.length && can('cups') ? ['cups' as const] : []), 'cash', 'done'];
  const [n, setN] = useState(0);
  const step = steps[n]!;
  const last = data.cash_sessions.filter((c) => c.staff_id === user.id && c.status === 'closed').pop();
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [float, setFloat] = useState(last ? String(last.opening_float_kes) : '');
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [note, setNote] = useState('');
  const [left, setLeft] = useState<Record<string, 'spoil' | 'own_use' | 'keep'>>({});
  const [result, setResult] = useState<{ variance: number; missing_units: number; missing_kes: number | null } | null>(null);
  const money = useMemo(() => dayMoney(data, day, user.id), [data, day, user.id]);
  const cash = countDenominations(Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, numOf(v)])));
  const expected = expectedCash(numOf(float), money);
  const already = data.cash_sessions.some((c) => c.day === day && c.staff_id === user.id && c.status === 'closed');
  const next = () => { setN(n + 1); window.scrollTo(0, 0); };
  const close = () => {
    let r: ReturnType<typeof closeDay> | null = null;
    const ok = act((d, a) => {
      r = closeDay(d, a, {
        opening_float: numOf(float), counted_cash: cash, note, counts: rows.filter((x) => (counts[x.p.id] ?? '') !== '').map((x) => ({ product_id: x.p.id, counted: toUnits(counts[x.p.id]!, x.p) })),
        cups: cups.flatMap((c) => { const as = left[c.p.id] ?? 'spoil'; return as === 'keep' ? [] : [{ product_id: c.p.id, qty: c.n, as }]; }),
      });
      return r.data;
    });
    if (ok && r) { setResult(r); next(); }
  };

  return (
    <Page title={t.funga} back>
      <div className="mb-4 flex gap-1" aria-hidden>{steps.map((s, i) => <span key={s} className={cx('h-1.5 flex-1 rounded', i <= n ? 'bg-orange' : 'bg-line')} />)}</div>
      {already && step !== 'done' && n === 0 && <Card className="mb-4"><p className="text-s16">{t.closed_already}</p></Card>}
      {step === 'count' && (
        <>
          <h2 className="wide text-s20 font-bold">{t.close_count}</h2>
          <p className="mb-4 text-s16 text-dim">{t.close_count_hint}</p>
          <CountRows rows={rows} v={counts} setV={setCounts} lang={lang} />
          <Btn big className="mt-5 w-full" onClick={next}>{rows.every((r) => (counts[r.p.id] ?? '') !== '') ? t.next : t.skip_rest}</Btn>
        </>
      )}
      {step === 'cups' && (
        <>
          <Back onClick={() => setN(n - 1)} /><h2 className="wide mb-3 text-s20 font-bold">{t.close_cups}</h2>
          <div className="grid gap-4">
            {cups.map(({ p, n: q }) => (
              <Card key={p.id}>
                <div className="mb-3 flex items-center gap-3"><FruitArt k={artKey(p)} photo={p.photo} size={40} /><span className="flex-1 text-s16 font-bold">{pick(lang, p)}</span><span className="narrow text-s28 font-extrabold">{q}</span></div>
                <Segmented label={pick(lang, p)} value={left[p.id] ?? 'spoil'} onChange={(v) => setLeft({ ...left, [p.id]: v })} options={[{ value: 'spoil', label: t.cups_thrown }, { value: 'own_use', label: t.cups_taken }, { value: 'keep', label: t.cups_keep }]} />
              </Card>
            ))}
          </div>
          <Btn big className="mt-5 w-full" onClick={next}>{t.next}</Btn>
        </>
      )}
      {step === 'cash' && (
        <>
          {n > 0 && <Back onClick={() => setN(n - 1)} />}
          <h2 className="wide text-s20 font-bold">{t.close_cash}</h2>
          <Field label={t.opening_float} className="mt-3"><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh 0" value={float} onChange={(e) => setFloat(e.target.value)} /></Field>
          <p className="mb-2 mt-4 text-s14 font-semibold text-dim">{t.how_many_each}</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            {DENOMINATIONS.map((v) => <label key={v} className="flex items-center gap-2"><span className="narrow w-14 shrink-0 text-right text-s20 font-bold">{v}</span><span className="text-dim">×</span><input className={cx(inputCls, 'num text-center')} inputMode="numeric" value={notes[v] ?? ''} onChange={(e) => setNotes({ ...notes, [v]: e.target.value.replace(/\D/g, '').slice(0, 4) })} aria-label={t.pieces_of(String(v))} /></label>)}
          </div>
          <div className="mt-5 flex items-baseline justify-between border-t border-line pt-3"><span className="text-s16 font-bold">{t.counted_cash}</span><span className="narrow text-s40 font-extrabold" data-testid="counted">{kes(cash)}</span></div>
          <p className="flex items-center justify-end gap-1.5 text-s14 text-dim"><span className="grid h-5 place-items-center rounded bg-white px-0.5"><MpesaIcon className="h-4 w-4" /></span>{t.mpesa_today(kes(money.mpesa + 0))}</p>
          <Field label={t.note} className="mt-3"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <Btn big className="mt-5 w-full" onClick={close} disabled={!Object.values(notes).some(Boolean) && expected > 0}>{t.close_now}</Btn>
        </>
      )}
      {step === 'done' && result && <Done r={result} expected={expected} cash={cash} tolerance={b.settings.cash_tolerance_kes} data={data} day={day} onEnd={() => go('leo')} />}
    </Page>
  );
}
const Back = ({ onClick }: { onClick: () => void }) => { const t = useT(); return <button onClick={onClick} className="press -ml-2 flex min-h-[48px] items-center gap-1 text-s16 font-semibold text-accent"><ChevronLeft size={20} />{t.back}</button>; };

function Done({ r, expected, cash, tolerance, data, day, onEnd }: { r: { variance: number; missing_units: number; missing_kes: number | null }; expected: number; cash: number; tolerance: number; data: FruitData; day: string; onEnd: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const can = useCan();
  const short = r.variance < -tolerance;
  const plan = can('buy') ? buyingPlan(data, addDays(day, 1)) : null;
  const lines = can('see_profit') ? brief(data, 'evening', new Date(), lang) : [];
  return (
    <div>
      <div className="flex items-center gap-3">{short ? <TriangleAlert size={36} className="shrink-0 text-rot" /> : <CheckCircle2 size={36} className="shrink-0 text-leaf" />}
        <div><p className="wide text-s28 font-extrabold leading-tight" data-testid="variance">{Math.abs(r.variance) <= tolerance && r.variance === 0 ? t.cash_right : r.variance > 0 ? t.cash_over(kes(r.variance)) : t.cash_short(kes(-r.variance))}</p><p className="text-s16 text-dim">{t.expected_counted(kes(expected), kes(cash))}</p></div></div>
      {r.missing_units > 0 && <Card className="mt-4"><p className="text-s16 font-bold text-ripe">{t.count_missing(r.missing_units, r.missing_kes ? kes(r.missing_kes) : '')}</p></Card>}
      {!!lines.length && <><H2>{t.evening_summary}</H2><Card><ul className="grid gap-2">{lines.map((l) => <li key={l} className="text-s16">{l}</li>)}</ul></Card></>}
      {plan && !!plan.lines.length && <><H2>{t.plan_tomorrow}</H2><List>{plan.lines.map((l) => { const p = data.products.find((x) => x.id === l.product_id)!; return <Row key={l.product_id} icon={<FruitArt k={artKey(p)} photo={p.photo} size={34} />} title={pick(lang, p)} sub={packs(l.packs, l.pack, lang)} value={can('see_costs') && l.cost_kes ? kes(l.cost_kes) : undefined} />; })}</List></>}
      <Btn big className="mt-6 w-full" onClick={onEnd}>{t.done}</Btn>
    </div>
  );
}
