// What the assistant shows under its words (the Hotel System's design): a torn-paper receipt, figures, or a list.
import { ChevronRight } from 'lucide-react';
import type { Card } from '@fruit/shared';
import { useApp, type Screen } from '@/lib/store';
import { useT } from '@/i18n';
import { cx, toneText } from './ui';

const TORN = 'linear-gradient(#000 0 0) top/100% calc(100% - 8px) no-repeat, radial-gradient(circle at 8px 0, transparent 5px, #000 5.5px) bottom/16px 8px repeat-x';
export function ChatCard({ card }: { card: Card }) {
  const t = useT();
  const go = useApp((s) => s.go);
  if (card.type === 'receipt') return (
    <div className="mt-2 w-full max-w-[300px] rounded-t-xl bg-[#FFF3E0] px-4 pb-5 pt-3 text-[#140F0A]" style={{ WebkitMask: TORN, mask: TORN }}>
      <p className="wide text-s16 font-extrabold">{card.title}</p>
      <div className="my-2 border-t border-dashed border-[#140F0A]/40" />
      {card.rows.map((r, i) => <div key={i} className="num flex justify-between gap-3 text-s14"><span className="min-w-0 break-words">{r.label}{r.sub ? `, ${r.sub}` : ''}</span><span className="shrink-0">{r.value}</span></div>)}
      {card.total && <><div className="my-2 border-t border-dashed border-[#140F0A]/40" /><div className="flex items-baseline justify-between"><span className="text-s14 font-bold">{t.total}</span><span className="narrow text-s28 font-extrabold">{card.total}</span></div></>}
      {card.note && <p className="text-s14">{card.note}</p>}
    </div>
  );
  return (
    <div className="mt-2 w-full max-w-[320px] rounded-2xl border border-line bg-surface p-3">
      <p className="wide text-s16 font-bold">{card.title}</p>
      <dl className={cx('mt-1', card.type === 'stats' ? 'grid grid-cols-2 gap-x-4 gap-y-2' : 'divide-y divide-line')}>
        {card.rows.map((r, i) => card.type === 'stats'
          ? <div key={i}><dt className="text-s14 text-dim">{r.label}</dt><dd className={cx('narrow text-s20 font-bold', r.tone && toneText[r.tone])}>{r.value}</dd></div>
          : <div key={i} className="flex items-baseline justify-between gap-3 py-1.5"><dt className="min-w-0 text-s16"><span className="break-words font-semibold">{r.label}</span>{r.sub && <span className={cx('block text-s14', r.tone ? toneText[r.tone] : 'text-dim')}>{r.sub}</span>}</dt><dd className="narrow shrink-0 text-s16 font-bold">{r.value}</dd></div>)}
      </dl>
      {card.total && <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2"><span className="text-s14 text-dim">{t.total}</span><span className="narrow text-s28 font-extrabold">{card.total}</span></div>}
      {card.note && <p className="mt-1 text-s14 text-dim">{card.note}</p>}
      {card.go && <button onClick={() => go(card.go as Screen)} className="mt-1 flex min-h-[44px] items-center gap-1 text-s14 font-bold text-accent">{t.open_it}<ChevronRight size={16} /></button>}
    </div>
  );
}
