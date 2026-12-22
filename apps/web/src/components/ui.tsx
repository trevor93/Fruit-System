// Small building blocks (ported from the Water System). Targets at least 48 px; primary actions sit low on the screen.
import { useEffect, type ReactNode } from 'react';
import { ChevronLeft, Delete, Minus, Plus, X } from 'lucide-react';
import { useBackClose } from '@/lib/backstack';
import { useApp } from '@/lib/store';
import { useT } from '@/i18n';

export function cx(...c: Array<string | false | null | undefined>) { return c.filter(Boolean).join(' '); }

export type Tone = 'leaf' | 'ripe' | 'rot' | 'dim' | 'orange';
export const toneText: Record<Tone, string> = { leaf: 'text-leaf', ripe: 'text-ripe', rot: 'text-rot', dim: 'text-dim', orange: 'text-accent' };
export const toneTint: Record<Tone, string> = { leaf: 'tint-leaf', ripe: 'tint-ripe', rot: 'tint-rot', dim: 'bg-sunk', orange: 'tint-orange' };

export function Btn(p: { children: ReactNode; onClick?: () => void; tone?: 'primary' | 'plain' | 'quiet' | 'danger' | 'leaf'; big?: boolean; disabled?: boolean; className?: string; type?: 'button' | 'submit'; ariaLabel?: string }) {
  const tone = p.tone ?? 'primary';
  return (
    <button type={p.type ?? 'button'} aria-label={p.ariaLabel} disabled={p.disabled} onClick={p.onClick}
      className={cx('press inline-flex items-center justify-center gap-2 rounded-xl font-bold disabled:opacity-40', p.big ? 'min-h-[60px] px-5 text-s20' : 'min-h-[48px] px-4 text-s16',
        tone === 'primary' && 'bg-orange text-black', tone === 'leaf' && 'bg-[#3FB950] text-black', tone === 'plain' && 'border border-line bg-surface text-ink',
        tone === 'quiet' && 'text-accent', tone === 'danger' && 'bg-[#FF7468] text-black', p.className)}>
      {p.children}
    </button>
  );
}

/** A bottom sheet: thumb-reachable; closes on the backdrop, Escape or the phone's back button. */
export function Sheet(p: { open: boolean; onClose: () => void; title: ReactNode; label?: string; children: ReactNode; footer?: ReactNode }) {
  const t = useT();
  useBackClose(p.open, p.onClose);
  useEffect(() => {
    if (!p.open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', k);
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', k); };
  }, [p.open]);
  if (!p.open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={p.label ?? (typeof p.title === 'string' ? p.title : undefined)}>
      <button aria-label={t.close} className="fade-in absolute inset-0 bg-black/65" onClick={p.onClose} tabIndex={-1} />
      <div className="sheet-in relative mx-auto flex max-h-[92dvh] w-full max-w-[520px] flex-col rounded-t-2xl border-t border-line bg-surface pb-safe">
        <div className="flex items-center justify-between gap-3 border-b border-line py-2 pl-4 pr-2">
          <h2 className="wide min-w-0 text-s20 font-bold">{p.title}</h2>
          <button aria-label={t.close} onClick={p.onClose} className="press grid h-12 w-12 shrink-0 place-items-center rounded-full text-dim"><X size={22} /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 py-4">{p.children}</div>
        {p.footer && <div className="border-t border-line px-4 py-3">{p.footer}</div>}
      </div>
    </div>
  );
}

/** A number keypad for shillings, counts, weights and PINs: big keys for sticky thumbs. */
export function Keypad(p: { value: string; onChange: (v: string) => void; dot?: boolean; max?: number }) {
  const t = useT();
  const press = (k: string) => {
    if (k === 'del') return p.onChange(p.value.slice(0, -1));
    if (k === '.' && p.value.includes('.')) return;
    const next = (p.value === '0' && k !== '.' ? '' : p.value) + k;
    if (next.replace('.', '').length > (p.max ?? 7)) return;
    p.onChange(next);
  };
  return (
    <div className="grid grid-cols-3 gap-2" data-noswipe>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', p.dot ? '.' : p.max === 4 ? '' : '00', '0', 'del'].map((k, i) => k ? (
        <button key={i} type="button" onClick={() => press(k)} className="press num grid min-h-[56px] place-items-center rounded-xl bg-sunk text-s28 font-semibold" aria-label={k === 'del' ? t.delete : k}>
          {k === 'del' ? <Delete size={24} /> : k}
        </button>
      ) : <span key={i} />)}
    </div>
  );
}
/** What the keypad has typed, big. */
export function Figure(p: { value: string; unit?: string; pre?: string; hint?: ReactNode }) {
  return (
    <div className="mb-3 text-center" aria-live="polite">
      <div className="narrow text-s40 font-extrabold">{p.pre && <span className="mr-1 text-s20 text-dim">{p.pre}</span>}{p.value || '0'}{p.unit && <span className="ml-1 text-s20 text-dim">{p.unit}</span>}</div>
      {p.hint && <div className="text-s14 text-dim">{p.hint}</div>}
    </div>
  );
}

/** A labelled field. `group` for a set of buttons (a <label> must hold one control, or taps go astray). */
export function Field(p: { label: string; children: ReactNode; hint?: ReactNode; group?: boolean; className?: string }) {
  const inner = (
    <>
      <span className="mb-1 block text-s14 font-semibold text-dim">{p.label}</span>
      {p.children}
      {p.hint && <span className="mt-1 block text-s14 text-dim">{p.hint}</span>}
    </>
  );
  return p.group ? <div role="group" aria-label={p.label} className={cx('block', p.className)}>{inner}</div> : <label className={cx('block', p.className)}>{inner}</label>;
}
export const inputCls = 'min-h-[48px] w-full min-w-0 rounded-xl border border-line bg-sunk px-3 text-s16 text-ink placeholder:text-dim';
export const numOf = (s: string) => Math.max(0, Math.round(Number(s.replace(/[^\d.]/g, '')) || 0));

export function Stepper(p: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  const min = p.min ?? 0;
  return (
    <div className="inline-grid grid-cols-[48px_minmax(44px,auto)_48px] items-center rounded-xl bg-sunk" role="group" aria-label={p.label}>
      <button type="button" aria-label={`− ${p.label}`} disabled={p.value <= min} onClick={() => p.onChange(Math.max(min, p.value - 1))} className="press grid h-12 w-12 place-items-center disabled:opacity-35"><Minus size={20} /></button>
      <span className="num text-center text-s20 font-bold" aria-live="polite">{p.value}</span>
      <button type="button" aria-label={`+ ${p.label}`} disabled={p.max !== undefined && p.value >= p.max} onClick={() => p.onChange(p.value + 1)} className="press grid h-12 w-12 place-items-center disabled:opacity-35"><Plus size={20} /></button>
    </div>
  );
}
export function Switch(p: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <button type="button" role="switch" aria-checked={p.on} onClick={() => p.onChange(!p.on)} className="flex min-h-[56px] w-full items-center justify-between gap-4 text-left">
      <span className="min-w-0"><span className="block text-s16 font-semibold">{p.label}</span>{p.sub && <span className="block text-s14 text-dim">{p.sub}</span>}</span>
      <span className={cx('flex h-8 w-[52px] shrink-0 items-center rounded-full p-1 transition-colors', p.on ? 'justify-end bg-orange' : 'justify-start bg-line')}><span className={cx('block h-6 w-6 rounded-full', p.on ? 'bg-black' : 'bg-dim')} /></span>
    </button>
  );
}
export function Chips<T extends string>(p: { value: T | null; options: Array<{ value: T; label: string; icon?: ReactNode }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={p.value === o.value} onClick={() => p.onChange(o.value)}
          className={cx('press inline-flex min-h-[48px] max-w-full items-center gap-2 rounded-xl border px-3.5 text-s16 font-semibold', p.value === o.value ? 'border-orange bg-orange text-black' : 'border-line bg-surface text-ink')}>
          {o.icon}<span className="truncate">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Pill(p: { children: ReactNode; tone?: Tone; className?: string }) {
  const tone = p.tone ?? 'dim';
  return <span className={cx('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[13px] font-bold', toneTint[tone], toneText[tone], p.className)}>{p.children}</span>;
}

/** A screen: title, a back arrow below the tabs, and the body. */
export function Page(p: { title: string; sub?: ReactNode; children: ReactNode; back?: boolean; right?: ReactNode }) {
  const t = useT();
  const back = useApp((s) => s.back);
  return (
    <div className="mx-auto w-full max-w-[520px] px-4">
      <div className="flex min-h-[56px] items-center gap-1 pt-2">
        {p.back && <button aria-label={t.back} onClick={back} className="press -ml-3 grid h-12 w-12 shrink-0 place-items-center rounded-full"><ChevronLeft size={26} /></button>}
        <div className="min-w-0 flex-1">
          <h1 className="wide text-s28 font-extrabold leading-tight">{p.title}</h1>
          {p.sub && <div className="text-s14 text-dim">{p.sub}</div>}
        </div>
        {p.right}
      </div>
      <div className="mt-3">{p.children}</div>
    </div>
  );
}
export function Card(p: { children: ReactNode; className?: string }) { return <div className={cx('rounded-2xl border border-line bg-surface p-4', p.className)}>{p.children}</div>; }
export function H2(p: { children: ReactNode; right?: ReactNode; className?: string }) {
  return <div className={cx('mb-2 mt-6 flex items-center justify-between gap-3', p.className)}><h2 className="wide text-s16 font-bold">{p.children}</h2>{p.right}</div>;
}
export function Empty(p: { text: string; action?: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line px-4 py-8 text-center"><p className="text-s16 text-dim">{p.text}</p>{p.action && <div className="mt-4">{p.action}</div>}</div>;
}
/** One row of a list: what, a line under it, and the figure on the right. */
export function Row(p: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; value?: ReactNode; valueSub?: ReactNode; tone?: Tone; onClick?: () => void; className?: string; label?: string }) {
  const inner = (
    <>
      {p.icon}
      <span className="min-w-0 flex-1"><span className="block break-words text-s16 font-semibold leading-snug">{p.title}</span>{p.sub && <span className="block break-words text-s14 text-dim">{p.sub}</span>}</span>
      {(p.value !== undefined || p.valueSub) && <span className="shrink-0 text-right"><span className={cx('narrow block text-s20 font-bold', p.tone && toneText[p.tone])}>{p.value}</span>{p.valueSub && <span className="block text-s14 text-dim">{p.valueSub}</span>}</span>}
    </>
  );
  const cls = cx('flex min-h-[60px] w-full items-center gap-3 py-2 text-left', p.className);
  return p.onClick ? <button type="button" onClick={p.onClick} aria-label={p.label} className={cls}>{inner}</button> : <div className={cls}>{inner}</div>;
}
export const List = (p: { children: ReactNode; className?: string }) => <div className={cx('divide-y divide-line rounded-2xl border border-line bg-surface px-4', p.className)}>{p.children}</div>;

export function Segmented<T extends string>(p: { value: T; options: Array<{ value: T; label: string; icon?: ReactNode }>; onChange: (v: T) => void; className?: string; label?: string }) {
  return (
    <div className={cx('grid gap-1 rounded-xl bg-sunk p-1', p.className)} style={{ gridTemplateColumns: `repeat(${p.options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={p.value === o.value} onClick={() => p.onChange(o.value)}
          className={cx('press inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-lg px-1 text-s14 font-bold', p.value === o.value ? 'bg-orange text-black' : 'text-ink')}>
          {o.icon}<span className="truncate">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Toasts() {
  const t = useT();
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[80] mx-auto flex max-w-[520px] flex-col gap-2 px-4 pt-safe" aria-live="polite">
      {toasts.map((x) => (
        <div key={x.id} className={cx('fade-in pointer-events-auto mt-2 flex min-h-[52px] items-center justify-between gap-3 rounded-xl px-4 py-2 text-s16 font-bold text-black', x.tone === 'ok' && 'bg-[#3FB950]', x.tone === 'warn' && 'bg-[#E0B21B]', x.tone === 'err' && 'bg-[#FF7468]')}>
          <span className="min-w-0 break-words">{x.text}</span>
          {x.undo && <button onClick={() => { x.undo?.(); dismiss(x.id); }} className="press min-h-[44px] shrink-0 rounded-lg bg-black px-3 text-s14 text-white">{t.undo}</button>}
        </div>
      ))}
    </div>
  );
}
