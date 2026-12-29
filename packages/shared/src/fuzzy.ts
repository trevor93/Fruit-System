// Finding a name the way people say it: "mama achieng" finds "Mama Achieng (office)", one typing slip is forgiven.
const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !['ya', 'wa', 'la', 'the', 'of'].includes(w));
function near(a: string, b: string): boolean {
  if (a === b || (a.length > 3 && b.startsWith(a))) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0;
  while (a[i] === b[i] && i < a.length) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
/** The best matches (all of them when they tie, so the assistant can ask which one). */
export function findByName<T>(rows: readonly T[], query: string, names: (r: T) => string[]): T[] {
  const q = clean(query);
  if (!q.length) return [];
  const scored = rows.map((r) => ({ r, s: Math.max(0, ...names(r).filter(Boolean).map((n) => { const w = clean(n); const hit = q.filter((x) => w.some((y) => near(x, y))).length; const same = q.filter((x) => w.includes(x)).length / 1000; return (hit === q.length ? 1 + hit / (w.length + 1) : hit / (q.length + 1)) + (hit ? same : 0); })) }));
  const top = Math.max(0, ...scored.map((x) => x.s));
  return top < 0.6 ? [] : scored.filter((x) => x.s === top).map((x) => x.r);
}
