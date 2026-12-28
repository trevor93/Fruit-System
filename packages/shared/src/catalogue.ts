// Appendix B: the starting catalogue shown at onboarding. The owner edits every value; prices start empty.
import { units } from './money';
import type { ItemKind, Lang, Product, Settings } from './types';

export type CatalogueRow = Pick<Product, 'name_sw' | 'name_en' | 'kind' | 'stock_unit' | 'ripen_days_min' | 'ripen_days_max' | 'life_days' | 'pieces_per_crate_hint' | 'grams_per_piece_hint'> & { key: string; words: string[]; sells: ItemKind[] };
const row = (key: string, name_sw: string, name_en: string, ripen: [number, number], life: number, sells: ItemKind[], words: string[], x: Partial<CatalogueRow> = {}): CatalogueRow => ({
  key, name_sw, name_en, kind: 'fruit', stock_unit: 'piece', ripen_days_min: ripen[0], ripen_days_max: ripen[1], life_days: life, pieces_per_crate_hint: null, grams_per_piece_hint: null, sells, words, ...x,
});
/** `words`: every way people say it (regional and Sheng forms), for the assistant. */
export const CATALOGUE: CatalogueRow[] = [
  row('mango', 'Embe', 'Mango', [1, 4], 6, ['piece', 'heap'], ['embe', 'maembe', 'mango', 'mangoes', 'mangos', 'ngowe', 'apple mango'], { pieces_per_crate_hint: 80 }),
  row('banana', 'Ndizi mbivu', 'Banana', [1, 3], 4, ['piece', 'heap'], ['ndizi', 'ndizi mbivu', 'banana', 'bananas', 'marigu'], { pieces_per_crate_hint: 120 }),
  row('avocado', 'Parachichi', 'Avocado', [2, 5], 7, ['piece', 'heap'], ['parachichi', 'maparachichi', 'avocado', 'avocados', 'avocadoes', 'ovacado', 'ovakado', 'avo', 'avos'], { pieces_per_crate_hint: 90 }),
  row('pineapple', 'Nanasi', 'Pineapple', [0, 2], 5, ['piece'], ['nanasi', 'mananasi', 'pineapple', 'pineapples'], { pieces_per_crate_hint: 12 }),
  row('watermelon', 'Tikiti maji', 'Watermelon', [0, 0], 7, ['piece'], ['tikiti', 'tikiti maji', 'matikiti', 'tikitimaji', 'watermelon', 'watermelons', 'melon', 'melons'], { pieces_per_crate_hint: 1 }),
  row('orange', 'Chungwa', 'Orange', [0, 0], 10, ['piece', 'heap', 'weight'], ['chungwa', 'machungwa', 'orange', 'oranges'], { pieces_per_crate_hint: 100, grams_per_piece_hint: 180 }),
  row('pawpaw', 'Papai', 'Pawpaw', [1, 3], 4, ['piece'], ['papai', 'mapapai', 'pawpaw', 'pawpaws', 'papaya', 'papayas'], { pieces_per_crate_hint: 15 }),
  row('passion', 'Pasheni', 'Passion fruit', [0, 2], 8, ['heap', 'weight'], ['pasheni', 'passion', 'passions', 'passion fruit', 'matunda ya pasheni'], { pieces_per_crate_hint: 150, grams_per_piece_hint: 50 }),
  row('apple', 'Tufaha', 'Apple', [0, 0], 14, ['piece', 'weight'], ['tufaha', 'matufaha', 'apple', 'apples', 'epo', 'maepo'], { pieces_per_crate_hint: 100, grams_per_piece_hint: 150 }),
  row('grapes', 'Zabibu', 'Grapes', [0, 0], 5, ['weight'], ['zabibu', 'grape', 'grapes'], { stock_unit: 'gram' }),
  row('guava', 'Pera', 'Guava', [1, 2], 4, ['heap'], ['pera', 'mapera', 'guava', 'guavas'], { pieces_per_crate_hint: 120 }),
  row('lemon', 'Limau', 'Lemon', [0, 0], 14, ['heap'], ['limau', 'malimau', 'ndimu', 'lemon', 'lemons', 'lime', 'limes'], { pieces_per_crate_hint: 150 }),
];
export const wordsFor = (p: Pick<Product, 'key' | 'name_sw' | 'name_en'>): string[] =>
  [...new Set([p.name_sw.toLowerCase(), p.name_en.toLowerCase(), ...(CATALOGUE.find((c) => c.key === p.key)?.words ?? [])])].filter(Boolean);

const PLURAL: Record<string, string> = { mango: 'mangoes', watermelon: 'watermelons', passion: 'passion fruits', grapes: 'grapes' };
/** "6 mangoes", "1 mango", "500 g of grapes": the English name after a number. */
export function named(p: Pick<Product, 'key' | 'name_en' | 'stock_unit'>, n: number): string {
  const one = p.name_en.toLowerCase();
  return p.stock_unit === 'gram' ? `of ${one}` : n === 1 ? one : PLURAL[p.key ?? ''] ?? (one.endsWith('s') ? one : `${one}s`);
}
/** "3 mangoes", "4.18 kg of grapes"; "embe 3", "zabibu 4.18 kg": stock units of a fruit, as people say them. */
export const amountOf = (p: Product, n: number, lang: Lang): string => (lang === 'sw' ? `${p.name_sw.toLowerCase()} ${units(n, p.stock_unit)}` : `${units(n, p.stock_unit)} ${named(p, n)}`);
/** "a, b and c". */
export const listOf = (xs: string[], lang: Lang): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${lang === 'sw' ? 'na' : 'and'} ${xs[xs.length - 1]}`);

export const DEFAULT_SETTINGS: Settings = {
  cash_tolerance_kes: 100, shrink_tolerance_pct: 2, markdown_step_pct: 20, plan_buffer_pct: 10, target_margin_pct: 30, supplier_limit_kes: 0,
  brief_times: { dawn: '04:30', midday: '12:30', evening: '20:30' }, zone_fees: {}, voice: true, sound: false, food_prompts: false, auto_receipts: false,
};
/** Appendix E. Prices change only with the founder. */
export const PLANS = {
  msingi: { monthly: 4500, weekly: 1050, daily: 150, actions: 1000 },
  biashara: { monthly: 7500, weekly: 1750, daily: 250, actions: 2500 },
  sauti: { monthly: 10500, weekly: 2450, daily: 350, actions: 5000 },
} as const;
/** The assistant asks before any money action above this. */
export const CONFIRM_ABOVE = 5000;
