// Swahili, Sheng and English number words → whole numbers (ported from the Duka System's swnum.ts, with the
// counting forms used for mitungi: mmoja, miwili, mitatu …, and "point"/"nukta" for meter readings).
const UNITS: Record<string, number> = {
  sifuri: 0, moja: 1, mbili: 2, tatu: 3, nne: 4, tano: 5, sita: 6, saba: 7, nane: 8, tisa: 9,
  mmoja: 1, miwili: 2, mitatu: 3, minne: 4, mitano: 5,
  kimoja: 1, viwili: 2, vitatu: 3, vinne: 4, vitano: 5, vinane: 8, minane: 8, manane: 8, wanane: 8,
  wawili: 2, watatu: 3, wanne: 4, watano: 5, mawili: 2, matatu: 3, manne: 4, matano: 5,
};
const TENS: Record<string, number> = { kumi: 10, ishirini: 20, thelathini: 30, arobaini: 40, hamsini: 50, sitini: 60, sabini: 70, themanini: 80, tisini: 90 };
const MULT: Record<string, number> = { mia: 100, elfu: 1000, laki: 100_000, milioni: 1_000_000 };
const SHENG: Record<string, number> = { mbao: 20, finje: 50, soo: 100, rwabe: 200, jiti: 1000, ngiri: 1000, thao: 1000 };
const EN: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
};

const get = (m: Record<string, number>, k: string | undefined): number | undefined => (k !== undefined && Object.prototype.hasOwnProperty.call(m, k) ? m[k] : undefined);
export const isNumWord = (w: string) =>
  get(UNITS, w) !== undefined || get(TENS, w) !== undefined || get(MULT, w) !== undefined || get(SHENG, w) !== undefined || get(EN, w) !== undefined || /^\d/.test(w);

/** "10kg" and "500g" are read as "10 kg" and "500 g". */
export const tokenize = (text: string) =>
  text.toLowerCase().replace(/(\d)(kilograms?|kilos?|kgs?|gramu|grams?|gms?|g)\b/g, '$1 $2').replace(/[?!;:]/g, ' ').replace(/,(?!\d{3})/g, ' ').replace(/\.(?!\d)/g, ' ').split(/\s+/).filter(Boolean);

/** TENS [na UNITS] | UNITS */
function small(tokens: string[], i: number): [number, number] {
  const w = tokens[i];
  const ten = get(TENS, w);
  if (ten !== undefined) {
    const u = get(UNITS, tokens[i + 2]);
    if (tokens[i + 1] === 'na' && u !== undefined) return [ten + u, i + 3];
    return [ten, i + 1];
  }
  const u = get(UNITS, w);
  if (u !== undefined) return [u, i + 1];
  return [0, i];
}

/** Swahili words from tokens[i]: "elfu moja mia mbili thelathini na nne" → 1234. */
function swahiliRun(tokens: string[], i: number): { value: number; end: number } {
  let total = 0;
  let j = i;
  while (j < tokens.length) {
    const t = tokens[j];
    const mult = get(MULT, t);
    if (mult !== undefined) {
      j++;
      if (tokens[j] === 'mia' && mult >= 1000) {
        j++;
        const [s, k] = small(tokens, j);
        total += (s || 1) * 100 * mult;
        j = k;
      } else {
        const [s, k] = small(tokens, j);
        total += (s || 1) * mult;
        j = k;
      }
    } else if (get(TENS, t) !== undefined || get(UNITS, t) !== undefined) {
      const [s, k] = small(tokens, j);
      total += s;
      j = k;
    } else if (t === 'na' && j > i && (get(TENS, tokens[j + 1]) !== undefined || get(UNITS, tokens[j + 1]) !== undefined || get(MULT, tokens[j + 1]) !== undefined)) {
      j++;
    } else break;
  }
  return { value: total, end: j };
}

export interface NumHit { value: number; start: number; end: number }

/** Every number expression in the text, in order (tokens span [start, end)). */
export function findNumbers(text: string): NumHit[] {
  const tokens = tokenize(text);
  const out: NumHit[] = [];
  let i = 0;
  while (i < tokens.length) {
    const w = tokens[i] as string;
    const m = w.match(/^(?:ksh|sh|kes)?(\d+(?:[.,]\d+)*)(k|bob|\/=|l)?$/);
    if (m && m[1]) {
      const digits = m[1];
      const value = /^\d{1,3}(,\d{3})+$/.test(digits) ? Number(digits.replace(/,/g, '')) : parseFloat(digits.replace(',', '.'));
      out.push({ value: m[2] === 'k' ? value * 1000 : value, start: i, end: i + 1 });
      i++;
      continue;
    }
    const sh = get(SHENG, w);
    if (sh !== undefined) {
      const [s, k] = small(tokens, i + 1);
      out.push({ value: s ? sh * s : sh, start: i, end: s ? k : i + 1 });
      i = s ? k : i + 1;
      continue;
    }
    if (get(EN, w) !== undefined) {
      let v = 0;
      let cur = 0;
      let j = i;
      while (j < tokens.length && (get(EN, tokens[j]) !== undefined || tokens[j] === 'and')) {
        const t = tokens[j] as string;
        if (t === 'and') { j++; continue; }
        const n = get(EN, t) as number;
        if (n === 100) cur = (cur || 1) * 100;
        else if (n === 1000) { v += (cur || 1) * 1000; cur = 0; }
        else cur += n;
        j++;
      }
      out.push({ value: v + cur, start: i, end: j });
      i = j;
      continue;
    }
    if (get(MULT, w) !== undefined || get(TENS, w) !== undefined || get(UNITS, w) !== undefined) {
      const run = swahiliRun(tokens, i);
      let value = run.value;
      let end = run.end;
      // "… point tano sita saba" / "nukta …": the digits after the point, one word per digit.
      if (tokens[end] === 'point' || tokens[end] === 'nukta') {
        let frac = '';
        let k = end + 1;
        while (k < tokens.length && get(UNITS, tokens[k]) !== undefined && frac.length < 3) { frac += String(get(UNITS, tokens[k])); k++; }
        if (frac) { value = Number(`${value}.${frac}`); end = k; }
      }
      out.push({ value, start: i, end });
      i = end;
      continue;
    }
    i++;
  }
  return out;
}
export function parseSwNumber(text: string): NumHit | null {
  return findNumbers(text)[0] ?? null;
}
