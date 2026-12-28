// Onboarding (section 8 item 18): the founder and the owner fill this in together, in minutes. The owner's name and
// PIN, the fruit and prices from Appendix B (edited), cups and juice, M-Pesa. The rest (suppliers, people, first
// purchase, first sale) is a short list on Today. On the live site the phone first joins with Naim's one-time code.
import { useState } from 'react';
import { Check, ChevronLeft } from 'lucide-react';
import { CATALOGUE, emptyData, phoned, startBook, wordsOf, WriteError, type BrandKey, type Business, type ItemKind, type StartPrice } from '@fruit/shared';
import { useApp } from '@/lib/store';
import { useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { savePin, validPin } from '@/lib/pin';
import { PACKS } from '@/brand/packs';
import { Wordmark } from '@/brand/Logo';
import { FruitArt } from '@/brand/fruits';
import { Btn, Chips, Field, Stepper, cx, inputCls, numOf } from '@/components/ui';
import { PinPad } from '@/components/PinPad';
import { LangButton } from './Lock';

type Step = 'code' | 'you' | 'pin' | 'fruit' | 'cups' | 'mpesa';
const HEAP: Record<string, number> = { mango: 4, banana: 6, avocado: 5, orange: 5, passion: 10, guava: 6, lemon: 6 };
const startPrices = (key: string): StartPrice[] => (CATALOGUE.find((c) => c.key === key)?.sells ?? ['piece']).map((kind) => ({ kind, qty: kind === 'heap' ? HEAP[key] ?? 5 : kind === 'weight' ? 1000 : 1, price_kes: 0 }));
const CUPS: Array<{ name_en: string; name_sw: string; kind: 'cut' | 'juice'; recipe: Record<string, number> }> = [
  { name_en: 'Fruit salad cup', name_sw: 'Kikombe cha saladi', kind: 'cut' as const, recipe: { mango: 0.25, pawpaw: 0.1, watermelon: 0.03, pineapple: 0.08, banana: 0.5 } },
  { name_en: 'Mango juice', name_sw: 'Juisi ya embe', kind: 'juice' as const, recipe: { mango: 1.5 } },
  { name_en: 'Passion juice', name_sw: 'Juisi ya pasheni', kind: 'juice' as const, recipe: { passion: 5 } },
];

export function Onboarding() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const toast = useApp((s) => s.toast);
  const steps: Step[] = [...(LIVE ? (['code'] as Step[]) : []), 'you', 'pin', 'fruit', 'cups', 'mpesa'];
  const [n, setN] = useState(0);
  const step = steps[n] as Step;
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [f, setF] = useState({ name: '', phone: '', business: 'FruitPhil', market: '', stall: '', brand: 'fruitphil' as BrandKey });
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState<string | null>(null);
  const [fruit, setFruit] = useState<Record<string, StartPrice[]>>({});
  const [cups, setCups] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<Business['mpesa_mode']>('till');
  const [number, setNumber] = useState('');
  const next = () => { setN(n + 1); window.scrollTo(0, 0); };
  // The PIN step starts empty each time it is opened, or its four full dots would leave no way on.
  const back = () => { setPin(steps[n - 1] === 'pin' || step === 'pin' ? '' : pin); setAgain(null); if (step !== 'pin' || again === null) setN(n - 1); };

  const join = async () => {
    setBusy(true);
    const r = await (await import('@/lib/cloud')).enrolDevice(code);
    setBusy(false);
    if (r.error) return toast(r.error, 'err');
    if (r.joined) return; // the business already has its book: the lock screen opens
    next();
  };
  const finish = async () => {
    setBusy(true);
    try {
      const owner = { name: f.name, phone: f.phone };
      const live = LIVE ? await (await import('@/lib/cloud')).firstOwner({ ...owner, pin }) : null;
      if (live?.error) { toast(live.error, 'err'); return; }
      const key = mode === 'paybill' ? 'paybill' : mode === 'pochi' ? 'pochi_phone' : 'till_number';
      const d = startBook({
        business: { ...(live?.business_id ? { id: live.business_id } : {}), name: f.business.trim(), market_name: f.market.trim(), stall_no: f.stall.trim(), brand_key: f.brand, mpesa_mode: mode, ...(mode === 'none' ? {} : { [key]: number.trim() }) },
        owner: { ...owner, ...(live?.staff_id ? { id: live.staff_id } : {}) },
        fruits: Object.entries(fruit).map(([k, prices]) => ({ key: k, prices })),
        cups: CUPS.map((c) => ({ ...c, price_kes: numOf(cups[c.name_en] ?? '') })),
      });
      const me = d.staff[0]!;
      await savePin(me.id, pin);
      const s = useApp.getState();
      useApp.setState({ data: emptyData() });
      s.commit(d);
      useApp.setState({ phase: 'ready' });
      s.signIn(me.id);
      if (LIVE) void import('@/lib/sync').then((m) => m.startSync());
    } catch (e) { toast(e instanceof WriteError ? wordsOf(e, lang) : t.try_again, 'err'); } finally { setBusy(false); }
  };
  const chosen = Object.keys(fruit);
  const priced = chosen.length > 0 && chosen.every((k) => fruit[k]!.some((p) => p.price_kes > 0));

  return (
    <div className="deep lamp-top min-h-[100dvh] bg-ground">
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[520px] flex-col px-4 pb-safe pt-safe">
      <div className="flex min-h-[72px] items-center justify-between gap-3">
        {n > 0 ? <button aria-label={t.back} onClick={back} className="press -ml-3 grid h-12 w-12 place-items-center"><ChevronLeft size={26} /></button> : <Wordmark name={f.business || 'Fruit System'} brand={f.brand} size={24} />}
        <LangButton />
      </div>
      <div className="mb-5 flex gap-1" aria-hidden>{steps.map((s, i) => <span key={s} className={cx('h-1.5 flex-1 rounded-full transition-colors duration-500', i <= n ? 'bg-orange' : 'bg-rule')} />)}</div>

      {step === 'code' && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void join(); }}>
          <Head title={t.ob_code_title} text={t.ob_code_text} />
          <Field label={t.ob_code} hint="FRUIT-XXXX-XXXX"><input className={cx(inputCls, 'num')} autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} required /></Field>
          <Btn big type="submit" disabled={busy || code.length < 15}>{busy ? t.wait : t.ob_join}</Btn>
        </form>
      )}
      {step === 'you' && (
        <form className="grid gap-4 pb-6" onSubmit={(e) => {
          e.preventDefault();
          // Said here, not four steps later when the book is written.
          try { phoned({ phone: f.phone }); next(); } catch (x) { toast(wordsOf(x, lang), 'err'); }
        }}>
          <Head title={t.ob_you_title} text={t.ob_you_text} />
          <Field label={t.ob_business}><input className={inputCls} value={f.business} onChange={(e) => setF({ ...f, business: e.target.value })} required minLength={2} maxLength={60} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.ob_market}><input className={inputCls} value={f.market} onChange={(e) => setF({ ...f, market: e.target.value })} /></Field>
            <Field label={t.ob_stall}><input className={inputCls} value={f.stall} onChange={(e) => setF({ ...f, stall: e.target.value })} /></Field>
          </div>
          <Field label={t.ob_owner}><input className={inputCls} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} maxLength={60} /></Field>
          <Field label={t.phone}><input className={inputCls} inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label={t.ob_look} group>
            <Chips label={t.ob_look} value={f.brand} onChange={(brand) => setF({ ...f, brand })} options={(Object.keys(PACKS) as BrandKey[]).map((k) => ({ value: k, label: k === 'custom' ? t.ob_own_name : PACKS[k].name }))} />
          </Field>
          <Btn big type="submit">{t.next}</Btn>
        </form>
      )}
      {step === 'pin' && (
        <div>
          <Head title={again === null ? t.pin_new : t.pin_again} text={t.ob_pin_text} />
          <PinPad value={pin} onChange={(v) => {
            setPin(v);
            if (!validPin(v)) return;
            if (again === null) { setAgain(v); setPin(''); }
            else if (again === v) next();
            else { toast(t.pin_mismatch, 'err'); setAgain(null); setPin(''); }
          }} />
        </div>
      )}
      {step === 'fruit' && (
        <div className="pb-6">
          <Head title={t.ob_fruit_title} text={t.ob_fruit_text} />
          <div className="mt-4 grid gap-2">
            {CATALOGUE.map((c) => {
              const on = fruit[c.key];
              const setPrice = (i: number, p: Partial<StartPrice>) => setFruit({ ...fruit, [c.key]: on!.map((x, j) => (j === i ? { ...x, ...p } : x)) });
              return (
                <div key={c.key} className={cx('nm-card transition-colors', on && '!border-orange')}>
                  <button type="button" aria-pressed={!!on} onClick={() => { const { [c.key]: gone, ...rest } = fruit; setFruit(gone ? rest : { ...fruit, [c.key]: startPrices(c.key) }); }} className="flex min-h-[60px] w-full items-center gap-3 px-3 text-left">
                    <FruitArt k={c.key} size={40} />
                    <span className="flex-1 text-s16 font-bold">{lang === 'sw' ? c.name_sw : c.name_en}</span>
                    <span className={cx('grid h-8 w-8 place-items-center rounded-full', on ? 'bg-orange text-black' : 'border-2 border-edge')}>{on && <Check size={18} strokeWidth={3} />}</span>
                  </button>
                  {on && (
                    <div className="grid gap-3 px-3 pb-3">
                      {on.map((p, i) => (
                        <div key={p.kind} className="flex items-end gap-3">
                          <Field label={kindLabel(t, p.kind, p.qty)} className="flex-1"><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={p.price_kes || ''} onChange={(e) => setPrice(i, { price_kes: numOf(e.target.value) })} /></Field>
                          {p.kind === 'heap' && <Stepper label={t.in_heap} value={p.qty} min={2} max={50} onChange={(qty) => setPrice(i, { qty })} />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="sticky bottom-0 -mx-4 mt-4 border-t border-line bg-ground px-4 py-3"><Btn big className="w-full" disabled={!priced} onClick={next}>{chosen.length && !priced ? t.ob_need_price : t.next}</Btn></div>
        </div>
      )}
      {step === 'cups' && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); next(); }}>
          <Head title={t.ob_cups_title} text={t.ob_cups_text} />
          {CUPS.map((c) => <div key={c.name_en} className="flex items-center gap-3"><FruitArt k={c.kind} size={44} /><Field label={lang === 'sw' ? c.name_sw : c.name_en} className="flex-1"><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={cups[c.name_en] ?? ''} onChange={(e) => setCups({ ...cups, [c.name_en]: e.target.value })} /></Field></div>)}
          <Btn big type="submit">{Object.values(cups).some((x) => numOf(x) > 0) ? t.next : t.ob_no_cups}</Btn>
        </form>
      )}
      {step === 'mpesa' && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void finish(); }}>
          <Head title={t.ob_mpesa_title} text={t.ob_mpesa_text} />
          <Chips label={t.ob_mpesa_title} value={mode} onChange={setMode} options={[{ value: 'till', label: t.mp_till }, { value: 'paybill', label: t.mp_paybill }, { value: 'pochi', label: t.mp_pochi }, { value: 'none', label: t.mp_none }]} />
          {mode !== 'none' && <Field label={mode === 'pochi' ? t.phone : t.mp_number}><input className={cx(inputCls, 'num')} inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} /></Field>}
          <Btn big type="submit" disabled={busy}>{busy ? t.wait : t.ob_open}</Btn>
        </form>
      )}
    </div>
    </div>
  );
}
const Head = ({ title, text }: { title: string; text: string }) => <div><h1 className="wide text-s28 font-extrabold">{title}</h1><p className="mt-1 text-s16 text-dim">{text}</p></div>;
export function kindLabel(t: ReturnType<typeof useT>, kind: ItemKind, qty: number): string {
  return kind === 'heap' ? t.price_heap(qty) : kind === 'weight' ? t.price_kilo : kind === 'cup' ? t.price_cup : kind === 'juice' ? t.price_juice : kind === 'platter' ? t.price_platter : kind === 'crate' ? t.price_crate : t.price_piece;
}
