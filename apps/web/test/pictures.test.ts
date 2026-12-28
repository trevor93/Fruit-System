import { existsSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CATALOGUE } from '@fruit/shared';
import { FruitArt } from '../src/brand/fruits';

const src = (k: string | null, photo?: string) => FruitArt({ k, photo }).props.src as string;
it('every fruit of the catalogue and every made product has its own light photograph', () => {
  for (const k of [...CATALOGUE.map((c) => c.key!), 'cut', 'juice', 'platter']) expect(src(k)).toBe(`/fruit/${k}.webp`);
  for (const k of [...CATALOGUE.map((c) => c.key!), 'cut', 'juice', 'platter', 'other']) {
    const file = new URL(`../public/fruit/${k}.webp`, import.meta.url);
    expect(existsSync(file), k).toBe(true);
    expect(statSync(file).size, k).toBeLessThan(26_000);
  }
});
it("shows the basket for a fruit of the owner's own, and her own photo before ours", () => {
  expect(src(null)).toBe('/fruit/other.webp');
  expect(src('tamarillo')).toBe('/fruit/other.webp');
  expect(src('mango', 'data:image/jpeg;base64,x')).toBe('data:image/jpeg;base64,x');
});
