// Only in the demo build (vite.config.ts): the fictional business of Appendix A, with everyone's PIN shown.
import { diff, emptyData, makeDemo as build } from '@fruit/shared';
import { saveOps } from './db';
import { savePin } from './pin';

export const DEMO_PINS: Record<string, string> = { owner: '1234', seller: '1111', delivery: '3333' };
export async function makeDemo() {
  const d = build(new Date());
  await saveOps(diff(emptyData(), d, new Date().toISOString()), false);
  const seen: Record<string, number> = {};
  for (const s of d.staff) { const k = (seen[s.role] = (seen[s.role] ?? 0) + 1); await savePin(s.id, k > 1 && s.role === 'seller' ? '2222' : DEMO_PINS[s.role] ?? '1234'); }
}
