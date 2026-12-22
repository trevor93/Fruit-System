// The assistant's twelve stickers (section 0.1, item 6), drawn for this app: a die-cut shape with a fruit from the stall
// and its words. They appear only in the chat.
import type { ReactNode } from 'react';
import { STICKERS, type StickerId } from '@fruit/shared';

const O = '#FF7A00', K = '#140F0A', W = '#FFF8F0', G = '#3FB950', Y = '#FFC533', R = '#E5483B', C = '#B5753A';
const leaf = (x: number, y: number, r = 0, s = 1) => <path d="M0 0C6-12 20-14 30-8 24 4 10 8 0 0Z" fill={G} stroke={K} strokeWidth="3" strokeLinejoin="round" transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} />;
const face = (x: number, y: number, mood: 'smile' | 'wink' | 'sleep' | 'wow' = 'smile') => (
  <g transform={`translate(${x} ${y})`} fill="none" stroke={K} strokeWidth="3.4" strokeLinecap="round">
    {mood === 'sleep' ? <path d="M-15 0q5 5 10 0M5 0q5 5 10 0" /> : <><circle cx="-10" cy="0" r="2.6" fill={K} />{mood === 'wink' ? <path d="M5 1q5-5 10 0" /> : <circle cx="10" cy="0" r="2.6" fill={K} />}</>}
    {mood === 'wow' ? <ellipse cx="0" cy="11" rx="4" ry="5" fill={K} /> : <path d={mood === 'sleep' ? 'M-4 11q4 3 8 0' : 'M-8 8q8 10 16 0'} />}
  </g>
);
const orange = (x: number, y: number, r: number, fill = O) => <><circle cx={x} cy={y} r={r} fill={fill} stroke={K} strokeWidth="3.5" />{leaf(x, y - r + 2, -20, r / 34)}</>;
const mango = (x: number, y: number, s = 1, fill = Y) => <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-34 6C-36-20-8-38 16-28 38-18 40 14 20 28-2 42-32 32-34 6Z" fill={fill} stroke={K} strokeWidth={3.5 / s} />{leaf(4, -30, -14, 0.9)}</g>;
const crate = (y: number, w = 96, rows = 2) => <g stroke={K} strokeWidth="3.2">{Array.from({ length: rows }, (_, i) => <rect key={i} x={80 - w / 2} y={y + i * 17} width={w} height="14" rx="3" fill={C} />)}<rect x={80 - w / 2 + 4} y={y - 4} width="9" height={rows * 17 + 6} rx="2" fill={C} /><rect x={80 + w / 2 - 13} y={y - 4} width="9" height={rows * 17 + 6} rx="2" fill={C} /></g>;
const rays = (c: string) => <g stroke={c} strokeWidth="5" strokeLinecap="round">{Array.from({ length: 12 }, (_, i) => <path key={i} d="M80 14V22" transform={`rotate(${i * 30} 80 64)`} />)}</g>;

const ART: Record<StickerId, ReactNode> = {
  sold: <>{mango(80, 62, 1.08)}{face(80, 60, 'wink')}<g transform="rotate(12 122 34)"><rect x="100" y="22" width="44" height="26" rx="4" fill={G} stroke={K} strokeWidth="3" /><circle cx="122" cy="35" r="7" fill={W} stroke={K} strokeWidth="2.5" /></g></>,
  paid: <>{orange(80, 64, 36)}<path d="M62 65l13 13 25-27" fill="none" stroke={K} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" /><path d="M62 65l13 13 25-27" fill="none" stroke={W} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" /></>,
  fresh: <>{rays(Y)}{orange(80, 66, 32, G)}{face(80, 66)}</>,
  sell_soon: <>{mango(74, 66, 1, '#E89B1C')}{face(72, 66, 'wow')}<circle cx="122" cy="38" r="19" fill={W} stroke={K} strokeWidth="3.5" /><path d="M122 27v11l8 6" fill="none" stroke={R} strokeWidth="4" strokeLinecap="round" /></>,
  debt_cleared: <><rect x="46" y="24" width="68" height="80" rx="6" fill={W} stroke={K} strokeWidth="3.5" /><path d="M57 44h46M57 58h46M57 72h30" stroke={K} strokeWidth="4" strokeLinecap="round" opacity=".45" /><path d="M42 84L118 36" stroke={O} strokeWidth="11" strokeLinecap="round" /><path d="M42 84L118 36" stroke={K} strokeWidth="2" strokeLinecap="round" />{orange(112, 88, 19)}</>,
  on_the_way: <><path d="M14 52h22M8 66h24M16 80h18" stroke={O} strokeWidth="5" strokeLinecap="round" /><path d="M58 82h50l12-24h14" fill="none" stroke={K} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /><circle cx="60" cy="92" r="14" fill={W} stroke={K} strokeWidth="6" /><circle cx="122" cy="92" r="14" fill={W} stroke={K} strokeWidth="6" /><rect x="44" y="42" width="44" height="34" rx="4" fill={C} stroke={K} strokeWidth="3.5" />{orange(56, 36, 12)}{orange(76, 36, 12, Y)}</>,
  well_done: <><path d="M56 82l-10 28 18-6 10 14 8-30M104 82l10 28-18-6-10 14-8-30" fill={R} stroke={K} strokeWidth="3" strokeLinejoin="round" />{orange(80, 58, 36, Y)}<path d="M80 36l7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2z" fill={O} stroke={K} strokeWidth="3" strokeLinejoin="round" /></>,
  thank_you: <>{orange(80, 66, 34)}{face(80, 66, 'smile')}<path d="M122 30c-6-10-20-3-14 8 3 6 9 10 14 14 5-4 11-8 14-14 6-11-8-18-14-8Z" fill={R} stroke={K} strokeWidth="3" /></>,
  good_morning: <><path d="M12 92h136" stroke={K} strokeWidth="4" strokeLinecap="round" /><g stroke={Y} strokeWidth="6" strokeLinecap="round">{[-60, -30, 0, 30, 60].map((a) => <path key={a} d="M80 24V36" transform={`rotate(${a} 80 90)`} />)}</g><path d="M40 91a40 40 0 0 1 80 0Z" fill={O} stroke={K} strokeWidth="3.5" />{face(80, 72)}</>,
  good_night: <><path d="M96 22a42 42 0 1 0 28 62A36 36 0 0 1 96 22Z" fill={Y} stroke={K} strokeWidth="3.5" strokeLinejoin="round" />{face(66, 70, 'sleep')}<path d="M118 30h14l-14 16h14M104 50h9l-9 10h9" fill="none" stroke={W} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></>,
  full_crate: <>{orange(52, 52, 18)}{orange(108, 52, 18, R)}{mango(80, 46, 0.7)}{crate(66)}</>,
  no_waste: <><circle cx="80" cy="64" r="42" fill="none" stroke={G} strokeWidth="9" strokeDasharray="70 18" strokeLinecap="round" />{mango(80, 66, 0.72)}{face(80, 66)}</>,
};
const SW: Record<StickerId, string> = {
  sold: 'Imeuzwa!', paid: 'Imelipwa', fresh: 'Fresh leo', sell_soon: 'Uza haraka', debt_cleared: 'Deni limeisha', on_the_way: 'Njiani', well_done: 'Kazi nzuri', thank_you: 'Asante', good_morning: 'Habari za asubuhi', good_night: 'Usiku mwema', full_crate: 'Mzigo umefika', no_waste: 'Hakuna hasara',
};
export function Sticker({ id, lang, size = 148 }: { id: StickerId; lang: 'en' | 'sw'; size?: number }) {
  const text = lang === 'sw' ? SW[id] : STICKERS[id];
  const dark = id === 'good_night';
  const fs = text.length > 13 ? 17 : text.length > 9 ? 20 : 24;
  return (
    <svg viewBox="0 0 160 160" width={size} height={size} role="img" aria-label={text} className="sticker-in -ml-1 mt-1">
      <path d="M80 4C118 4 150 26 152 66c1 18-4 28-3 44 1 26-18 44-69 44S10 136 11 110c1-16-4-26-3-44C10 26 42 4 80 4Z" fill={W} stroke={K} strokeWidth="2" />
      <path d="M80 11c35 0 63 20 65 56 1 17-4 27-3 42 1 23-16 38-62 38s-63-15-62-38c1-15-4-25-3-42C17 31 45 11 80 11Z" fill={dark ? '#231A3A' : '#FFE9CF'} />
      {ART[id]}
      <text x="80" y="136" textAnchor="middle" fontSize={fs} fontWeight="900" fill={O} stroke={K} strokeWidth="6" paintOrder="stroke" strokeLinejoin="round" style={{ fontVariationSettings: "'wdth' 100" }}>{text}</text>
    </svg>
  );
}
