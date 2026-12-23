// Flat drawings for the sale tiles until the owner's own photos are taken (11.1). One shape per fruit, so the tile is
// recognised before it is read.
import type { ReactNode } from 'react';

const leaf = <path d="M33 13c0-6 4-10 11-10 0 6-4 10-11 10Z" fill="#3FB950" />;
const stem = <path d="M32 15c0-4-1-6-3-9" fill="none" stroke="#7A4E24" strokeWidth="3" strokeLinecap="round" />;
const ART: Record<string, ReactNode> = {
  mango: <>{leaf}<path d="M32 13c13 0 22 9 22 22 0 14-11 23-24 23C17 58 9 48 10 37c1-13 10-24 22-24Z" fill="#FFB020" /><path d="M32 13c13 0 22 9 22 22 0 7-3 13-7 17 1-16-6-29-19-38 1-1 3-1 4-1Z" fill="#F2622E" /></>,
  banana: <><path d="M12 12c2 22 14 34 40 34 2 4 0 8-4 9C24 60 5 42 6 14c1-3 5-4 6-2Z" fill="#FFD23F" /><path d="M12 12c2 22 14 34 40 34" fill="none" stroke="#D99A0B" strokeWidth="3" strokeLinecap="round" /><path d="M5 9h8v5H5z" fill="#7A4E24" /></>,
  avocado: <><path d="M32 5c7 0 10 7 12 15 2 7 8 11 8 21 0 11-9 18-20 18s-20-7-20-18c0-10 6-14 8-21 2-8 5-15 12-15Z" fill="#2F6B34" /><path d="M32 11c5 0 7 6 8 12 2 7 7 10 7 18 0 8-7 13-15 13s-15-5-15-13c0-8 5-11 7-18 1-6 3-12 8-12Z" fill="#D6E58A" /><circle cx="32" cy="41" r="8.5" fill="#8A5A2B" /></>,
  pineapple: <><path d="M32 22 20 4l9 6 3-8 3 8 9-6-12 18Z" fill="#3FB950" /><ellipse cx="32" cy="40" rx="16" ry="20" fill="#F2A71B" /><path d="m19 30 25 20M17 40l18 17M27 22l20 17M45 30 20 50M47 40 29 57M37 22 17 39" stroke="#B86F0C" strokeWidth="2" /></>,
  watermelon: <><path d="M4 22a28 28 0 0 0 56 0Z" fill="#2F8F46" /><path d="M9 22a23 23 0 0 0 46 0Z" fill="#F5EFE6" /><path d="M12 22a20 20 0 0 0 40 0Z" fill="#F0453A" /><g fill="#140F0A"><ellipse cx="24" cy="29" rx="1.8" ry="2.6" /><ellipse cx="32" cy="34" rx="1.8" ry="2.6" /><ellipse cx="40" cy="29" rx="1.8" ry="2.6" /></g></>,
  orange: <>{leaf}<circle cx="32" cy="36" r="22" fill="#FF8A1F" /><path d="M18 32a15 15 0 0 1 9-11" fill="none" stroke="#FFC07A" strokeWidth="4" strokeLinecap="round" /></>,
  pawpaw: <><path d="M32 4c8 0 11 8 14 17 2 7 5 12 5 20 0 11-8 19-19 19s-19-8-19-19c0-8 3-13 5-20C21 12 24 4 32 4Z" fill="#E8930C" /><path d="M32 10c5 0 8 7 10 14 2 6 4 10 4 17 0 8-6 13-14 13s-14-5-14-13c0-7 2-11 4-17 2-7 5-14 10-14Z" fill="#FF7F4D" /><path d="M32 26c4 0 6 6 6 13s-2 11-6 11-6-4-6-11 2-13 6-13Z" fill="#B33A1E" /><g fill="#140F0A"><circle cx="30" cy="34" r="2" /><circle cx="34" cy="38" r="2" /><circle cx="30" cy="42" r="2" /><circle cx="34" cy="45" r="2" /></g></>,
  passion: <><circle cx="24" cy="36" r="18" fill="#6B3A78" /><circle cx="42" cy="38" r="17" fill="#F5EFE6" stroke="#6B3A78" strokeWidth="4" /><circle cx="42" cy="38" r="11" fill="#F2A71B" /><g fill="#140F0A"><circle cx="38" cy="35" r="2" /><circle cx="45" cy="34" r="2" /><circle cx="40" cy="42" r="2" /><circle cx="46" cy="41" r="2" /></g></>,
  apple: <>{leaf}{stem}<path d="M32 19c4-4 21-6 22 13 1 14-9 27-16 27-3 0-4-2-6-2s-3 2-6 2c-7 0-17-13-16-27 1-19 18-17 22-13Z" fill="#E0312C" /><path d="M17 32c0-5 2-8 6-9" fill="none" stroke="#FF9A8C" strokeWidth="4" strokeLinecap="round" /></>,
  grapes: <>{leaf}{stem}<g fill="#8E4BB5"><circle cx="19" cy="25" r="7.5" /><circle cx="32" cy="25" r="7.5" /><circle cx="45" cy="25" r="7.5" /><circle cx="25.500" cy="36" r="7.500" /><circle cx="38.500" cy="36" r="7.500" /><circle cx="32" cy="47" r="7.500" /></g><g fill="#C99BE3"><circle cx="17" cy="22.500" r="2" /><circle cx="30" cy="22.500" r="2" /><circle cx="43" cy="22.500" r="2" /><circle cx="23.500" cy="33.500" r="2" /><circle cx="36.500" cy="33.500" r="2" /></g></>,
  guava: <>{leaf}<circle cx="32" cy="36" r="22" fill="#A8C93A" /><circle cx="32" cy="36" r="16.500" fill="#FF8E8E" /><g fill="#F5EFE6"><circle cx="27" cy="31" r="1.900" /><circle cx="36" cy="30" r="1.900" /><circle cx="39" cy="38" r="1.900" /><circle cx="31" cy="43" r="1.900" /><circle cx="25" cy="39" r="1.900" /></g></>,
  lemon: <><path d="M8 40c-3-1-4-4-2-7 2-1 4-1 5-3 5-10 16-16 27-14 6 1 9 4 13 4 4-1 7 2 6 6 0 4 2 7 1 12-3 11-14 19-26 18-8 0-13-6-19-12-2-2-3-3-5-4Z" fill="#FFE04A" /><path d="M20 32c3-5 8-8 14-9" fill="none" stroke="#FFF6BF" strokeWidth="4" strokeLinecap="round" /></>,
  cut: <><path d="M12 24h40l-5 34H17Z" fill="#F5EFE6" /><path d="M14.500 41h35L47 58H17Z" fill="#FF7A00" /><circle cx="21" cy="20" r="8" fill="#F0453A" /><circle cx="33" cy="16" r="8.500" fill="#FFD23F" /><circle cx="44" cy="20" r="8" fill="#3FB950" /><path d="M10 23h44v5H10z" fill="#C9BFB0" /></>,
  juice: <><path d="M38 20 44 3l7 2" fill="none" stroke="#FF7468" strokeWidth="4" strokeLinecap="round" /><path d="M14 18h36l-4 41H18Z" fill="#F5EFE6" /><path d="M16.500 29h31L45 56H19Z" fill="#FFA51F" /><path d="M12 15h40v6H12z" fill="#C9BFB0" /></>,
  platter: <><ellipse cx="32" cy="44" rx="28" ry="10" fill="#C9BFB0" /><ellipse cx="32" cy="42" rx="24" ry="7" fill="#F5EFE6" /><path d="M10 39a13 13 0 0 1 24-3Z" fill="#F0453A" /><circle cx="37" cy="31" r="9" fill="#FF8A1F" /><path d="M40 40c0-8 5-13 14-14 1 8-3 14-10 15Z" fill="#3FB950" /></>,
  other: <>{leaf}<circle cx="32" cy="36" r="22" fill="#8A5A2B" /><path d="M20 36h24M32 24v24" stroke="#F5EFE6" strokeWidth="4" strokeLinecap="round" /></>,
};
export function FruitArt({ k, photo, size = 44, className }: { k: string | null | undefined; photo?: string | null; size?: number; className?: string }) {
  if (photo) return <img src={photo} alt="" className={`shrink-0 rounded-xl object-cover ${className ?? ''}`} loading="lazy" style={{ width: size, height: size }} />;
  return <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className={`fruit shrink-0 ${className ?? ''}`}>{ART[k ?? 'other'] ?? ART.other}</svg>;
}
/** Which drawing a product gets: its own fruit, or its kind (cup, juice, platter). */
export const artKey = (p: { key: string | null; kind: string } | undefined, itemKind?: string): string => (itemKind === 'platter' ? 'platter' : p?.key ?? (p?.kind === 'cut' ? 'cut' : p?.kind === 'juice' ? 'juice' : 'other'));
