// The signature (11.5): every batch and sale tile carries a freshness ribbon, and Stock draws each fruit as a stack of
// crates, one per batch, coloured by its ribbon.
import { daysLeft, freshness, onHand, type Batch, type FruitData, type Freshness } from '@fruit/shared';
import type { Tone } from './ui';

export const FRESH_TONE: Record<Freshness, Tone> = { fresh: 'leaf', ripe: 'ripe', sell_today: 'rot' };
export const FRESH_COLOR: Record<Freshness, string> = { fresh: 'var(--leaf)', ripe: 'var(--ripe)', sell_today: 'var(--rot)' };

export function Ribbon({ batch, today, life, className }: { batch: Batch | null; today: string; life: number; className?: string }) {
  if (!batch) return <div className={`ribbon ${className ?? ''}`} aria-hidden />;
  const left = Math.max(0, daysLeft(batch, today));
  return <div className={`ribbon ${className ?? ''}`} aria-hidden><i style={{ width: `${Math.max(8, Math.min(100, (left / Math.max(1, life)) * 100))}%`, background: FRESH_COLOR[freshness(batch, today)] }} /></div>;
}
/** One crate per batch, oldest at the bottom; the width of a crate is how much is left in it. */
export function CrateStack({ d, batches, today, width = 64 }: { d: FruitData; batches: Batch[]; today: string; width?: number }) {
  const shown = batches.slice(0, 5);
  const most = Math.max(1, ...shown.map((b) => onHand(d, b)));
  const h = 13;
  const H = 5 * h + 3;
  return (
    <svg width={width} height={H} viewBox={`0 0 64 ${H}`} aria-hidden className="shrink-0">
      <path d={`M2 ${H - 1.5}h60`} stroke="var(--line)" strokeWidth="2" />
      {shown.map((b, i) => {
        const w = 20 + 40 * (onHand(d, b) / most);
        const y = H - 3 - (i + 1) * h;
        const c = FRESH_COLOR[freshness(b, today)];
        return <g key={b.id}><rect x={(64 - w) / 2} y={y} width={w} height={h - 2} rx="2" fill={c} /><path d={`M${(64 - w) / 2 + 4} ${y + 5.5}h${w - 8}`} stroke="var(--surface)" strokeWidth="1.6" /></g>;
      })}
    </svg>
  );
}
