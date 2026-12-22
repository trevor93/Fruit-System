// Only in the demo build (vite.config.ts): the fictional business of Appendix A, with everyone's PIN shown.
import { diff, emptyData } from '@fruit/shared';
import { makeDemo as build } from '@fruit/shared/src/demo';
import { saveOps } from './db';
import { savePin } from './pin';

const DEMO_PINS: Record<string, string> = { owner: '1234', seller: '1111', delivery: '3333' };
export async function makeDemo() {
  const d = build(new Date());
  await saveOps(diff(emptyData(), d, new Date().toISOString()), false);
  for (const x of d.staff) await savePin(x.id, DEMO_PINS[x.role] ?? '1234');
}
