// Small building blocks: the Naim design system's own parts (the nm- classes, naim/naim.css) with this app's behaviour.
// Targets at least 48 px; primary actions sit low on the screen.
import { useEffect, type ReactNode } from 'react';
import { AlertTriangle, Check, ChevronLeft, Delete, Leaf, Mic, Minus, Plus, X } from 'lucide-react';
import { useBackClose } from '@/lib/backstack';
import { useDialogFocus } from '@/lib/focus';
import { useAgentOn } from '@/lib/care';
import { useApp } from '@/lib/store';
import { useT } from '@/i18n';
import { HermesIcon } from './ServiceIcons';

export function cx(...c: Array<string | false | null | undefined>) { return c.filter(Boolean).join(' '); }

export type Tone = 'leaf' | 'ripe' | 'rot' | 'dim' | 'orange';
export const toneText: Record<Tone, string> = { leaf: 'text-leaf', ripe: 'text-ripe', rot: 'text-rot', dim: 'text-dim', orange: 'text-accent' };
export const toneTint: Record<Tone, string> = { leaf: 'tint-leaf', ripe: 'tint-ripe', rot: 'tint-rot', dim: 'bg-sunk', orange: 'tint-orange' };

export function Btn(p: { children: ReactNode; onClick?: () => void; tone?: 'primary' | 'plain' | 'quiet' | 'danger' | 'leaf'; big?: boolean; disabled?: boolean; className?: string; type?: 'button' | 'submit'; ariaLabel?: string }) {
  const tone = p.tone ?? 'primary';
  return (
    <button type={p.type ?? 'button'} aria-label={p.ariaLabel} disabled={p.disabled} onClick={p.onClick}
      className={cx('nm-btn', p.big ? 'nm-btn-hero' : 'nm-btn-touch', tone === 'primary' && 'nm-btn-primary', tone === 'plain' && 'nm-btn-outline', tone === 'quiet' && 'text-accent',
        tone === 'leaf' && 'bg-[var(--success)] text-black', tone === 'danger' && 'nm-btn-danger', p.className)}>
      {p.children}
    </button>
  );
}

/** A bottom sheet: thumb-reachable; closes on the backdrop, Escape or the phone's back button. */
export function Sheet(p: { open: boolean; onClose: () => void; title: ReactNode; label?: string; children: ReactNode; footer?: ReactNode }) {
  const t = useT();
  useBackClose(p.open, p.onClose);
  const box = useDialogFocus<HTMLDivElement>(p.open);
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
    <div ref={box} tabIndex={-1} className="fixed inset-0 z-[70] flex flex-col justify-end outline-none" role="dialog" aria-modal="true" aria-label={p.label ?? (typeof p.title === 'string' ? p.title : undefined)}>
      <button aria-label={t.close} className="fade-in absolute inset-0 bg-[var(--scrim)]" onClick={p.onClose} tabIndex={-1} />
      <div className="sheet-in relative mx-auto flex max-h-[92dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-sheet border-t border-rule bg-[var(--surface-2)] pb-safe shadow-3">
        <span className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full bg-rule" aria-hidden />
        <div className="flex items-center justify-between gap-3 border-b border-line pb-2 pl-5 pr-2 pt-4">
          <h2 className="wide min-w-0 text-[22px] font-bold leading-tight">{p.title}</h2>
          <button aria-label={t.close} onClick={p.onClose} className="press grid h-12 w-12 shrink-0 place-items-center rounded-full text-dim"><X size={22} /></button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 py-5">{p.children}</div>
        {p.footer && <div className="border-t border-line px-5 py-3">{p.footer}</div>}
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
    <div className="nm-keypad" data-noswipe>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', p.dot ? '.' : p.max === 4 ? '' : '00', '0', 'del'].map((k, i) => k ? (
        <button key={i} type="button" onClick={() => press(k)} className="nm-key num" aria-label={k === 'del' ? t.delete : k}>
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
      <div className="narrow text-[48px] font-extrabold leading-[56px]">{p.pre && <span className="mr-1 text-s20 text-dim">{p.pre}</span>}{p.value || '0'}{p.unit && <span className="ml-1 text-s20 text-dim">{p.unit}</span>}</div>
      {p.hint && <div className="text-s14 text-dim">{p.hint}</div>}
    </div>
  );
}

/** A labelled field. `group` for a set of buttons (a <label> must hold one control, or taps go astray). */
export function Field(p: { label: string; children: ReactNode; hint?: ReactNode; group?: boolean; className?: string }) {
  const inner = (
    <>
      <span className="mb-1.5 block text-s14 font-medium">{p.label}</span>
      {p.children}
      {p.hint && <span className="mt-1 block text-s14 text-dim">{p.hint}</span>}
    </>
  );
  return p.group ? <div role="group" aria-label={p.label} className={cx('block', p.className)}>{inner}</div> : <label className={cx('block', p.className)}>{inner}</label>;
}
export const inputCls = 'min-h-[48px] w-full min-w-0 rounded-lg border border-edge bg-surface px-3 text-s16 text-ink placeholder:text-dim';
export const numOf = (s: string) => Math.max(0, Math.round(Number(s.replace(/[^\d.]/g, '')) || 0));

export function Stepper(p: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  const min = p.min ?? 0;
  return (
    <div className="nm-stepper" role="group" aria-label={p.label}>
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
      <span className={cx('flex h-8 w-[52px] shrink-0 items-center rounded-full border p-[3px] transition-colors', p.on ? 'justify-end border-orange bg-orange' : 'justify-start border-edge bg-sunk')}><span className={cx('block h-6 w-6 rounded-full', p.on ? 'bg-black' : 'bg-edge')} /></span>
    </button>
  );
}
export function Chips<T extends string>(p: { value: T | null; options: Array<{ value: T; label: string; icon?: ReactNode }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={p.value === o.value} onClick={() => p.onChange(o.value)}
          className={cx('nm-chip max-w-full text-s16', p.value === o.value && 'border-orange bg-orange font-bold text-black')}>
          {o.icon}<span className="truncate">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Pill(p: { children: ReactNode; tone?: Tone; className?: string }) {
  const tone = p.tone ?? 'dim';
  return <span className={cx('inline-flex min-h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-4', toneTint[tone], toneText[tone], p.className)}>{p.children}</span>;
}

/** Under the title of the working pages: a sentence that does this page's work, so nobody has to do it by hand. */
function AskRow() {
  const t = useT();
  const say = useApp((s) => (t.asks as Record<string, string>)[s.screen]);
  const go = useApp((s) => s.go);
  const on = useAgentOn();
  if (!say || !on) return null;
  return (
    <button onClick={() => go('msaidizi', 'voice')} className="press no-print mt-3 flex min-h-[52px] w-full items-center gap-3 rounded-full border border-line bg-surface py-1.5 pl-2 pr-1.5 text-left">
      <HermesIcon className="h-9 w-9 shrink-0" />
      <span className="min-w-0 flex-1 text-[15px] leading-tight text-dim">{say}</span>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-orange text-black"><Mic size={19} /></span>
    </button>
  );
}
/** A screen: title, a back arrow below the tabs, and the body. */
export function Page(p: { title: string; sub?: ReactNode; children: ReactNode; back?: boolean; right?: ReactNode }) {
  const t = useT();
  const back = useApp((s) => s.back);
  return (
    <div className="mx-auto w-full max-w-[520px] px-4">
      <div className="flex min-h-[64px] items-center gap-1 pt-3">
        {p.back && <button aria-label={t.back} onClick={back} className="press -ml-3 grid h-12 w-12 shrink-0 place-items-center rounded-full"><ChevronLeft size={26} /></button>}
        <div className="min-w-0 flex-1">
          <h1 className={cx('wide font-extrabold leading-[1.1]', p.title.length > 10 && p.right ? 'text-[25px]' : 'text-[30px]')}>{p.title}</h1>
          {p.sub && <div className="mt-0.5 text-s16 text-dim">{p.sub}</div>}
        </div>
        {p.right}
      </div>
      <AskRow />
      <div className="mt-4">{p.children}</div>
    </div>
  );
}
export function Card(p: { children: ReactNode; className?: string }) { return <div className={cx('nm-card p-5', p.className)}>{p.children}</div>; }
/** The one number a screen is about, on the dark tile with a light in its corner. One on a screen, never two. */
export function Lamp(p: { label?: ReactNode; value: number; foot?: ReactNode; right?: ReactNode; bad?: boolean; testId?: string; className?: string; children?: ReactNode }) {
  const figure = Math.abs(p.value).toLocaleString('en-KE');
  return (
    <section className={cx('deep nm-kpi nm-kpi-lamp !gap-0 overflow-hidden !p-5 shadow-2', p.className)}>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          {p.label && <p className="text-s16 font-medium">{p.label}</p>}
          <div className={cx('wide num mt-1 whitespace-nowrap font-extrabold leading-none tracking-[-0.04em]', figure.length > 7 ? 'text-[clamp(30px,10vw,44px)]' : 'text-[clamp(42px,14.5vw,60px)]', p.bad && 'text-rot')} data-testid={p.testId}>{p.value < 0 && '−'}<span className="mr-1.5 align-[0.5em] text-[0.36em] font-bold tracking-normal text-dim">KSh</span>{figure}</div>
        </div>
        {p.right}
      </div>
      {p.foot && <div className="mt-2 text-s16 text-dim">{p.foot}</div>}
      {p.children}
    </section>
  );
}
export function H2(p: { children: ReactNode; right?: ReactNode; className?: string }) {
  return <div className={cx('mb-2 mt-7 flex min-h-8 items-center justify-between gap-3', p.className)}><h2 className="wide text-s20 font-bold">{p.children}</h2>{p.right}</div>;
}
export function Empty(p: { text: string; action?: ReactNode; icon?: ReactNode }) {
  return <div className="nm-card grid justify-items-center px-6 py-10 text-center"><span className="nm-disc nm-disc-lg mb-3">{p.icon ?? <Leaf size={22} />}</span><p className="max-w-[34ch] text-s16 text-dim" style={{ textWrap: 'balance' }}>{p.text}</p>{p.action && <div className="mt-4">{p.action}</div>}</div>;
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
  const cls = cx('flex min-h-[64px] w-full items-center gap-3 py-2.5 text-left', p.className);
  return p.onClick ? <button type="button" onClick={p.onClick} aria-label={p.label} className={cls}>{inner}</button> : <div className={cls}>{inner}</div>;
}
export const List = (p: { children: ReactNode; className?: string }) => <div className={cx('nm-card divide-y divide-line px-4', p.className)}>{p.children}</div>;

export function Segmented<T extends string>(p: { value: T; options: Array<{ value: T; label: string; icon?: ReactNode }>; onChange: (v: T) => void; className?: string; label?: string }) {
  return (
    <div className={cx('grid gap-0.5 rounded-full bg-sunk p-1', p.className)} style={{ gridTemplateColumns: `repeat(${p.options.length}, minmax(0, 1fr))` }} role="radiogroup" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={p.value === o.value} onClick={() => p.onChange(o.value)}
          className={cx('press inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-full px-1 text-[15px] max-[379px]:gap-1 max-[379px]:px-0.5 max-[379px]:text-[14px]', p.value === o.value ? 'bg-orange font-bold text-black' : 'font-medium text-dim')}>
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
        <div key={x.id} className="nm-toast pointer-events-auto mt-2 w-full max-w-none text-s16">
          <span className={cx('nm-disc', x.tone === 'ok' ? 'nm-tone-success' : x.tone === 'warn' ? 'nm-tone-warning' : 'nm-tone-danger')}>{x.tone === 'ok' ? <Check size={18} strokeWidth={2.6} /> : <AlertTriangle size={18} />}</span>
          <span className="min-w-0 flex-1 break-words font-semibold">{x.text}</span>
          {x.undo && <button onClick={() => { x.undo?.(); dismiss(x.id); }} className="nm-btn nm-btn-soft min-h-[44px] shrink-0 font-bold">{t.undo}</button>}
        </div>
      ))}
    </div>
  );
}
