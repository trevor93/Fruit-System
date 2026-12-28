// The assistant's twelve stickers (section 0.1, item 6): a die-cut shape, the app's own fruit photographs (D38) with a white
// cut edge, and the words. What says the meaning (the tick, the clock, the crate) is drawn flat. They appear only in the chat.
import type { ReactNode } from 'react';
import { STICKERS, type StickerId } from '@fruit/shared';

const O = '#FF7A00', K = '#140F0A', W = '#FFF8F0', G = '#2FA043', Y = '#FFC533', R = '#E5483B', C = '#C68A4C', D = '#A86F36';
/** A photograph from public/fruit, centred on x, y. */
const photo = (k: string, x: number, y: number, s: number, r = 0) => <image href={`/fruit/${k}.webp`} x={x - s / 2} y={y - s / 2} width={s} height={s} transform={`rotate(${r} ${x} ${y})`} />;
/** One piece of the sticker: a white cut edge around everything in it, and a soft shadow. */
const Cut = ({ children }: { children: ReactNode }) => <g filter="url(#sticker-cut)">{children}</g>;
const rays = (n: number, from: number, step: number, y: number) => <g stroke={Y} strokeWidth="6" strokeLinecap="round">{Array.from({ length: n }, (_, i) => <path key={i} d={`M80 ${y - 54}v9`} transform={`rotate(${from + i * step} 80 ${y})`} />)}</g>;

const ART: Record<StickerId, ReactNode> = {
  sold: <><Cut>{photo('mango', 72, 66, 96)}</Cut><Cut><g transform="rotate(10 116 38)"><rect x="92" y="24" width="48" height="29" rx="4" fill={G} /><rect x="96" y="28" width="40" height="21" rx="2" fill="none" stroke={W} strokeWidth="1.6" opacity=".7" /><circle cx="116" cy="38.5" r="7" fill={W} /></g></Cut></>,
  paid: <><Cut>{photo('orange', 74, 64, 98)}</Cut><Cut><circle cx="112" cy="86" r="18" fill={G} /><path d="M103 86.5l6.5 6.5 12-13" fill="none" stroke={W} strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" /></Cut></>,
  fresh: <>{rays(7, -90, 30, 68)}<Cut>{photo('avocado', 80, 68, 84)}</Cut></>,
  sell_soon: <><Cut>{photo('banana', 74, 68, 98)}</Cut><Cut><circle cx="117" cy="38" r="19" fill={R} /><circle cx="117" cy="38" r="14.5" fill={W} /><path d="M117 29v9.5l6.5 4.5" fill="none" stroke={K} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" /></Cut></>,
  debt_cleared: <><Cut><path d="M44 26a5 5 0 0 1 5-5h58a5 5 0 0 1 5 5v82l-8.5-6-8.5 6-8.5-6-8.5 6-8.5-6-8.5 6-8.5-6-8.5 6Z" fill="#fff" /><path d="M56 38h44M56 52h44M56 66h30" stroke={K} strokeWidth="4.5" strokeLinecap="round" opacity=".28" /><path d="M46 78L110 32" stroke={O} strokeWidth="9" strokeLinecap="round" /></Cut><Cut>{photo('apple', 112, 88, 48)}</Cut></>,
  on_the_way: <><path d="M23 58h12M19 71h14M23 84h8" stroke={O} strokeWidth="5" strokeLinecap="round" /><Cut><path d="M110 50l12 46M102 49h15" fill="none" stroke={K} strokeWidth="5" strokeLinecap="round" /><path d="M40 92c-2-12 5-18 15-18h18c7 0 10 4 11 12h12c3 0 5-1 6-4l6-26c1-3 8-3 9 0l4 18c1 5-1 8-5 9-6 2-8 5-9 9H40Z" fill={O} /><path d="M44 75c0-5 3-7 8-7h22c5 0 7 3 7 7Z" fill={K} /><circle cx="54" cy="97" r="12" fill={K} /><circle cx="54" cy="97" r="4.5" fill={W} /><circle cx="122" cy="97" r="12" fill={K} /><circle cx="122" cy="97" r="4.5" fill={W} />{photo('other', 60, 45, 58)}</Cut></>,
  well_done: <><Cut><path d="M58 76l-12 36 17-6 10 12 9-32M102 76l12 36-17-6-10 12-9-32" fill={R} /><path d={Array.from({ length: 32 }, (_, i) => { const q = i * Math.PI / 16, r = i % 2 ? 37 : 42; return `${i ? 'L' : 'M'}${(80 + r * Math.sin(q)).toFixed(1)} ${(58 - r * Math.cos(q)).toFixed(1)}`; }).join('') + 'Z'} fill={Y} strokeLinejoin="round" stroke={Y} strokeWidth="3" /><circle cx="80" cy="58" r="33" fill={W} /></Cut>{photo('pineapple', 80, 57, 64)}</>,
  thank_you: <><Cut>{photo('guava', 77, 72, 108)}</Cut><Cut><path d="M118 27c-6-10-21-3-15 9 3 6 10 11 15 15 5-4 12-9 15-15 6-12-9-19-15-9Z" fill={R} /></Cut></>,
  good_morning: <>{rays(5, -64, 32, 80)}<clipPath id="sticker-dawn"><path d="M0 0h160v94H0z" /></clipPath><g clipPath="url(#sticker-dawn)"><Cut>{photo('orange', 80, 87, 96)}</Cut></g><path d="M24 95h112" stroke={K} strokeWidth="4" strokeLinecap="round" /></>,
  good_night: <><Cut><path d="M92 22a42 42 0 1 0 30 62A36 36 0 0 1 92 22Z" fill={Y} /></Cut><Cut>{photo('passion', 98, 88, 62)}</Cut><path d="M112 31h14l-14 16h14M98 49h9l-9 10h9" fill="none" stroke={W} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></>,
  full_crate: <Cut>{photo('pineapple', 58, 48, 72, -10)}{photo('banana', 104, 52, 52, 8)}{photo('mango', 80, 56, 48)}{photo('orange', 54, 64, 38)}{photo('apple', 106, 64, 38)}<path d="M40 74h80v28H40z" fill="#5E3B1B" /><path d="M34 72h92v14H34zM36 90h88v14H36z" fill={C} /><path d="M38 68h10v40H38zM112 68h10v40h-10z" fill={D} /></Cut>,
  no_waste: <><Cut><circle cx="80" cy="66" r="44" fill="none" stroke={G} strokeWidth="8" strokeDasharray="70 22" strokeLinecap="round" /></Cut><Cut>{photo('cut', 80, 66, 62)}</Cut></>,
};
const SW: Record<StickerId, string> = {
  sold: 'Imeuzwa!', paid: 'Imelipwa', fresh: 'Fresh leo', sell_soon: 'Uza haraka', debt_cleared: 'Deni limeisha', on_the_way: 'Njiani', well_done: 'Kazi nzuri', thank_you: 'Asante', good_morning: 'Habari za asubuhi', good_night: 'Usiku mwema', full_crate: 'Mzigo umefika', no_waste: 'Hakuna hasara',
};
export function Sticker({ id, lang, size = 148 }: { id: StickerId; lang: 'en' | 'sw'; size?: number }) {
  const text = lang === 'sw' ? SW[id] : STICKERS[id];
  const dark = id === 'good_night';
  const lines = text.length > 14 ? [text.slice(0, text.lastIndexOf(' ')), text.slice(text.lastIndexOf(' ') + 1)] : [text];
  const fs = lines.length > 1 ? 18 : Math.min(24, 210 / text.length); // the words stay inside the sticker
  return (
    <svg viewBox="0 0 160 160" width={size} height={size} role="img" aria-label={text} className="sticker-in -ml-1 mt-1">
      <path d="M80 4C118 4 150 26 152 66c1 18-4 28-3 44 1 26-18 44-69 44S10 136 11 110c1-16-4-26-3-44C10 26 42 4 80 4Z" fill={W} stroke={K} strokeWidth="2" />
      <path d="M80 11c35 0 63 20 65 56 1 17-4 27-3 42 1 23-16 38-62 38s-63-15-62-38c1-15-4-25-3-42C17 31 45 11 80 11Z" fill={dark ? '#231A3A' : '#FFE9CF'} />
      <filter id="sticker-cut" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="1.7" /><feComponentTransfer result="edge"><feFuncA type="linear" slope="18" intercept="-1" /></feComponentTransfer>
        <feFlood floodColor="#fff" /><feComposite in2="edge" operator="in" result="white" />
        <feGaussianBlur in="edge" stdDeviation="2" /><feOffset dy="2" /><feComponentTransfer result="shade"><feFuncR type="linear" slope="0" /><feFuncG type="linear" slope="0" /><feFuncB type="linear" slope="0" /><feFuncA type="linear" slope=".3" /></feComponentTransfer>
        <feMerge><feMergeNode in="shade" /><feMergeNode in="white" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      {ART[id]}
      {lines.map((l, i) => <text key={l} x="80" y={137 - (lines.length - 1 - i) * fs} textAnchor="middle" fontSize={fs} fontWeight="900" fill={O} stroke={K} strokeWidth={fs / 4} paintOrder="stroke" strokeLinejoin="round">{l}</text>)}
    </svg>
  );
}
