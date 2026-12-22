import { useApp } from '@/lib/store';
import { biz, type Lang, type Product } from '@fruit/shared';
import { en } from './en';
import { sw } from './sw';

/** Every string of the app. English is the default; sw.ts must have the same keys (TypeScript checks it). */
export type Dict = { [K in keyof typeof en]: (typeof en)[K] extends (...a: infer A) => string ? (...a: A) => string : string };
export const DICTS: Record<Lang, Dict> = { en, sw };
export const useT = (): Dict => DICTS[useApp((s) => s.lang)];
export const pick = (lang: Lang, p: Pick<Product, 'name_en' | 'name_sw'> | undefined): string => (p ? (lang === 'sw' ? p.name_sw : p.name_en) || p.name_en : '');
export const useBiz = () => useApp((s) => biz(s.data));
