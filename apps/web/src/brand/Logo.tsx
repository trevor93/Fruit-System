import { useEffect } from 'react';
import type { BrandKey } from '@fruit/shared';
import { PACKS } from './packs';

/** The client's logo in one line: their own lettering when they have it, otherwise the name in their display face.
 *  Their lettering is drawn for a black ground (`deep` in index.css). */
export function Wordmark({ name, brand, size = 22, className }: { name: string; brand: BrandKey; size?: number; className?: string }) {
  const pack = PACKS[brand] ?? PACKS.custom;
  useEffect(() => { void pack.load(); }, [pack]);
  if (pack.art) return (
    <span className={`flex min-w-0 items-center gap-2 ${className ?? ''}`}>
      <img src={pack.art.mark} alt="" width={578} height={378} style={{ height: size * 1.75, width: 'auto' }} className="shrink-0" />
      <img src={pack.art.word} alt={name} width={640} height={134} style={{ height: size, width: 'auto' }} className="min-w-0 shrink object-contain" />
    </span>
  );
  return (
    <span className={`flex min-w-0 items-center gap-2 ${className ?? ''}`}>
      <img src="/logo-mark.svg" alt="" style={{ height: size * 1.35, width: 'auto' }} className="shrink-0" />
      <span className="line-clamp-2 min-w-0 break-words font-extrabold leading-tight" style={{ fontFamily: `${pack.face}, var(--font-display)`, fontSize: size }}>{name || 'Fruit System'}</span>
    </span>
  );
}
/** The whole logo, for the front door. */
export function BigLogo({ name, brand, line, className }: { name: string; brand: BrandKey; line?: string; className?: string }) {
  const art = PACKS[brand]?.art;
  if (art) return <img src={art.full} alt={line ? `${name}. ${line}` : name} width={640} height={640} className={`mix-blend-lighten ${className ?? ''}`} />;
  return <span className={`grid justify-items-center gap-3 text-center ${className ?? ''}`}><img src="/logo-mark.svg" alt="" className="h-24 w-auto" /><span className="wide text-s40 font-extrabold" style={{ fontFamily: `${PACKS[brand]?.face ?? 'var(--font-display)'}, var(--font-display)` }}>{name}</span>{line && <span className="text-s16 text-dim">{line}</span>}</span>;
}
