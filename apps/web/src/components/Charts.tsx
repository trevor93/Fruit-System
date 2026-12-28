// The report's charts: one measure, one colour each, drawn with plain elements. Tap or point at a mark to read it.
// The same numbers are in the table under "Every day".
import { useState } from 'react';
import { kes, num } from '@fruit/shared';
import { useT } from '@/i18n';
import { cx } from './ui';

const nice = (max: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, max))); return ([1, 2, 2.5, 5, 10].find((m) => m * p >= max) ?? 10) * p; };
export const compact = (n: number) => (n >= 10_000 ? `${num(Math.round(n / 100) / 10)}K` : num(n));

export function DayBars({ rows, label }: { rows: Array<{ key: string; name: string; value: number; note?: string }>; label: string }) {
  const [on, setOn] = useState<number | null>(null);
  const top = nice(Math.max(1, ...rows.map((r) => r.value)));
  const best = rows.reduce((b, r, i) => (r.value > (rows[b]?.value ?? 0) ? i : b), 0);
  const at = on ?? best;
  const r = rows[at];
  const every = Math.ceil(rows.length / 7);
  return (
    <figure data-noswipe>
      <figcaption className="mb-2 flex items-baseline justify-between gap-3"><span className="text-s14 text-dim">{label}</span>{r && <span className="text-right text-s14"><b className="narrow text-s20">{kes(r.value)}</b> <span className="text-dim">{r.name}{r.note ? `, ${r.note}` : ''}</span></span>}</figcaption>
      <div className="relative h-44 border-b border-rule">
        {[1, 0.5].map((f) => <div key={f} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${f * 100}%` }}><span className="num absolute right-0 top-1 pl-1 text-[12px] leading-none text-dim">{compact(top * f)}</span></div>)}
        <div className="absolute inset-0 flex items-end gap-[2px] pr-9" onPointerLeave={() => setOn(null)}>
          {rows.map((x, i) => <button key={x.key} aria-label={`${x.name}: ${kes(x.value)}`} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onClick={() => setOn(i)} className="flex h-full min-w-0 flex-1 items-end justify-center"><span className={cx('grow block w-full max-w-[24px] rounded-t-[5px] transition-colors duration-200', i === at ? 'bg-ink' : 'bg-[var(--chart-1)]')} style={{ height: `${(x.value / top) * 100}%`, minHeight: x.value ? 2 : 0, animationDelay: `${Math.min(i * 18, 360)}ms` }} /></button>)}
        </div>
      </div>
      <div className="mt-1 flex gap-[2px] pr-9" aria-hidden>{rows.map((x, i) => <span key={x.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[12px] text-dim">{i % every === 0 ? x.name.split(' ')[0] : ''}</span>)}</div>
    </figure>
  );
}
/** Long names, one number at the end of each bar. A loss is drawn in the alarm colour with its minus sign. */
export function NameBars({ rows }: { rows: Array<{ key: string; name: string; value: number; show: string; sub?: string }> }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div className="grid gap-3">
      {rows.map((r) => (
        <div key={r.key}>
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate text-s16 font-semibold">{r.name}</span><span className="narrow shrink-0 text-s16 font-bold">{r.show}</span></div>
          <div className="mt-1.5 h-2.5 rounded-full bg-sunk"><span className={cx('block h-2.5 rounded-full', r.value < 0 ? 'bg-rot' : 'bg-[var(--chart-1)]')} style={{ width: `${Math.max(1, (Math.abs(r.value) / max) * 100)}%` }} /></div>
          {r.sub && <p className="mt-0.5 text-s14 text-dim">{r.sub}</p>}
        </div>
      ))}
    </div>
  );
}
const oclock = (h: number) => `${String(h).padStart(2, '0')}:00`;
/** The busy hours as a strip: the fuller the orange, the more was sold. */
export function HourStrip({ hours, label }: { hours: number[]; label: string }) {
  const t = useT();
  const [on, setOn] = useState<number | null>(null);
  const first = hours.findIndex((h) => h > 0);
  if (first < 0) return null;
  const last = hours.length - 1 - [...hours].reverse().findIndex((h) => h > 0);
  const max = Math.max(...hours);
  const at = on ?? hours.indexOf(max);
  const list = hours.slice(first, last + 1);
  return (
    <figure data-noswipe>
      <figcaption className="mb-2 flex items-baseline justify-between gap-3"><span className="text-s14 text-dim">{label}</span><span className="text-s14"><b className="narrow text-s20">{kes(hours[at] ?? 0)}</b> <span className="text-dim">{t.hour_from(oclock(at))}</span></span></figcaption>
      <div className="flex gap-[2px]" onPointerLeave={() => setOn(null)}>{list.map((v, i) => <button key={i} aria-label={`${oclock(first + i)}, ${kes(v)}`} onPointerEnter={() => setOn(first + i)} onClick={() => setOn(first + i)} onFocus={() => setOn(first + i)} className="h-12 min-w-0 flex-1 rounded-md" style={{ background: v ? `color-mix(in srgb, var(--orange) ${Math.round(18 + 82 * (v / max))}%, var(--surface-3))` : 'var(--surface-3)' }} />)}</div>
      <div className="mt-1 flex justify-between text-[12px] text-dim" aria-hidden><span>{oclock(first)}</span><span>{oclock(last + 1)}</span></div>
    </figure>
  );
}
