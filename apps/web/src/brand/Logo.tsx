import { useEffect } from 'react';
import type { BrandKey } from '@fruit/shared';
import { PACKS } from './packs';

/** The name in the client's display face, beside the mark. */
export function Wordmark({ name, brand, size = 22, className }: { name: string; brand: BrandKey; size?: number; className?: string }) {
  const pack = PACKS[brand] ?? PACKS.custom;
  useEffect(() => { void pack.load(); }, [pack]);
  return (
    <span className={`flex min-w-0 items-center gap-2 ${className ?? ''}`}>
      <img src="/logo-mark.svg" alt="" style={{ height: size * 1.35, width: 'auto' }} className="shrink-0" />
      <span className="line-clamp-2 min-w-0 break-words font-extrabold leading-tight" style={{ fontFamily: `${pack.face}, 'Archivo Variable', sans-serif`, fontSize: size }}>{name || 'Fruit System'}</span>
    </span>
  );
}
