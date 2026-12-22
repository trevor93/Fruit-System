// The client's brand pack (11.2 and section 0.1 item 2): a name, a line, a display face and a logo. The colours stay
// black and orange. Set by businesses.brand_key; switching needs no code change. Fonts load only for the pack in use.
import type { BrandKey } from '@fruit/shared';

export interface Pack { name: string; line: [string, string]; face: string; load: () => Promise<unknown> }
export const PACKS: Record<BrandKey, Pack> = {
  custom: { name: 'My own name', line: ['', ''], face: "'Archivo Variable'", load: () => Promise.resolve() },
  fungu: { name: 'Fungu', line: ['Big heaps, good price.', 'Fungu kubwa, bei poa.'], face: "'Baloo 2'", load: () => import('@fontsource/baloo-2/800.css') },
  'matunda-bora': { name: 'Matunda Bora', line: ['Good fruit every day.', 'Matunda bora kila siku.'], face: "'Fraunces Variable'", load: () => import('@fontsource-variable/fraunces/index.css') },
  'tamu-tamu': { name: 'Tamu Tamu', line: ['Sweet in every bite.', 'Tamu kila tunda.'], face: "'Rubik'", load: () => import('@fontsource/rubik/800.css') },
  shambani: { name: 'Shambani', line: ['From the farm, today.', 'Kutoka shambani, leo hii.'], face: "'Bricolage Grotesque Variable'", load: () => import('@fontsource-variable/bricolage-grotesque/index.css') },
};
