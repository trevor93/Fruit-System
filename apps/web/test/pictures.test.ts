import { existsSync, statSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CATALOGUE, STICKERS, type StickerId } from '@fruit/shared';
import { FruitArt } from '../src/brand/fruits';
import { Sticker } from '../src/brand/stickers';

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
it('every chat sticker shows real photographs that ship with the app, and says its words in both languages', () => {
  for (const id of Object.keys(STICKERS) as StickerId[]) for (const lang of ['en', 'sw'] as const) {
    const html = renderToStaticMarkup(createElement(Sticker, { id, lang }));
    const pictures = [...html.matchAll(/href="\/(fruit\/\w+\.webp)"/g)].map((m) => m[1]!);
    expect(pictures.length, id).toBeGreaterThan(0);
    for (const f of pictures) expect(existsSync(new URL(`../public/${f}`, import.meta.url)), `${id}: ${f}`).toBe(true);
    const words = [...html.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map((m) => m[1]).join(' ');
    expect(html).toContain(`aria-label="${words}"`);
    if (lang === 'en') expect(words).toBe(STICKERS[id]);
  }
});
