// The fruit pictures: real photographs, cut out, that ship with the app and open without a network (public/fruit, D38).
// The owner's own photo of a fruit always comes first.
const PICTURES = new Set(['mango', 'banana', 'avocado', 'pineapple', 'watermelon', 'orange', 'pawpaw', 'passion', 'apple', 'grapes', 'guava', 'lemon', 'cut', 'juice', 'platter']);

export function FruitArt({ k, photo, size = 44, className }: { k: string | null | undefined; photo?: string | null; size?: number; className?: string }) {
  if (photo) return <img src={photo} alt="" className={`shrink-0 rounded-xl object-cover ${className ?? ''}`} loading="lazy" style={{ width: size, height: size }} />;
  const key = k && PICTURES.has(k) ? k : 'other'; // a basket of fruit stands in for a fruit without its own picture
  return <img src={`/fruit/${key}.webp`} alt="" width={size} height={size} decoding="async" draggable={false} className={`fruit shrink-0 ${className ?? ''}`} style={{ width: size, height: size }} />;
}
/** Which picture a product gets: its own fruit, or its kind (cup, juice, platter). */
export const artKey = (p: { key: string | null; kind: string } | undefined, itemKind?: string): string => (itemKind === 'platter' ? 'platter' : p?.key ?? (p?.kind === 'cut' ? 'cut' : p?.kind === 'juice' ? 'juice' : 'other'));
