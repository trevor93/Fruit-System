// The client's brand pack (11.2 and section 0.1 item 2): a name, a line, a display face and a logo. The colours stay
// black and orange. Set by businesses.brand_key; switching needs no code change. Fonts load only for the pack in use.
import type { BrandKey } from '@fruit/shared';

/** `art`: the client's own logo, drawn on black: the whole of it, its lettering and its picture. */
export interface Pack { name: string; line: [string, string]; face: string; load: () => Promise<unknown>; art?: { full: string; word: string; mark: string } }
const ready = () => Promise.resolve();
export const PACKS: Record<BrandKey, Pack> = {
  custom: { name: 'My own name', line: ['', ''], face: 'var(--font-display)', load: ready },
  fruitphil: { name: 'FruitPhil', line: ['Delivering quality', 'Tunaleta ubora'], face: 'var(--font-display)', load: ready, art: { full: '/brand/fruitphil/logo.webp', word: '/brand/fruitphil/word.webp', mark: '/brand/fruitphil/basket.webp' } },
  fungu: { name: 'Fungu', line: ['Big heaps, good price.', 'Fungu kubwa, bei poa.'], face: "'Baloo 2'", load: () => import('@fontsource/baloo-2/800.css') },
  'matunda-bora': { name: 'Matunda Bora', line: ['Good fruit every day.', 'Matunda bora kila siku.'], face: "'Fraunces Variable'", load: () => import('@fontsource-variable/fraunces/index.css') },
  'tamu-tamu': { name: 'Tamu Tamu', line: ['Sweet in every bite.', 'Tamu kila tunda.'], face: "'Rubik'", load: () => import('@fontsource/rubik/800.css') },
  shambani: { name: 'Shambani', line: ['From the farm, today.', 'Kutoka shambani, leo hii.'], face: 'var(--font-display)', load: ready },
};
