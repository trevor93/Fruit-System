// The public page /o/<slug>, opened from the QR: prices, choose, day and place, send. No account and no PIN. On the
// live site it talks to /api/shop and /api/orders; before that it works on this phone's own book.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Clock, MapPin, Minus, Plus } from 'lucide-react';
import { addDays, businessDay, kes, orderView, placeOrder, shopInfo, sum, waLink, windowsLeft, wordsOf, type Window, type OrderView, type Shop } from '@fruit/shared';
import { useApp } from '@/lib/store';
import { useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { FruitArt, artKey } from '@/brand/fruits';
import { BigLogo, Wordmark } from '@/brand/Logo';
import { WhatsAppIcon } from '@/components/ServiceIcons';
import { Btn, Card, Chips, Empty, Field, H2, Pill, Segmented, cx, inputCls } from '@/components/ui';
import { LangButton } from './Lock';
import { kindLabel } from './Onboarding';

const RouteTrack = lazy(async () => ({ default: (await import('@/naim/show.js')).RouteTrack }));
const KEY = 'fruit:my-order';
/** How far along the road each step is drawn. */
const ROAD: Partial<Record<OrderView['status'], number>> = { new: 0.06, packed: 0.24, on_the_way: 0.62, delivered: 1, collected: 1 };
export function OrderPage() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const phase = useApp((s) => s.phase);
  const slug = decodeURIComponent(window.location.pathname.split('/')[2] ?? '');
  const [shop, setShop] = useState<Shop | null>(null);
  const [gone, setGone] = useState(false);
  const [n, setN] = useState<Record<string, number>>({});
  const [f, setF] = useState({ name: '', phone: '', landmark: '', note: '', window: 'asubuhi', zone: '', pin: '' });
  // In the evening the first day to order for is tomorrow.
  const now = new Date();
  const today = businessDay(now);
  const first = windowsLeft(today, now).length ? today : addDays(today, 1);
  const [day, setDay] = useState(first);
  const [pickup, setPickup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<(OrderView & { phone: string }) | null>(() => { try { return JSON.parse(localStorage.getItem(`${KEY}:${slug}`) ?? 'null') as never; } catch { return null; } });

  useEffect(() => {
    if (LIVE) { void fetch(`/api/shop?slug=${encodeURIComponent(slug)}`).then(async (r) => (r.ok ? setShop((await r.json()) as Shop) : setGone(true))).catch(() => setGone(true)); return; }
    if (phase === 'opening') return;
    const d = useApp.getState().data;
    if (d.businesses[0]?.slug === slug) setShop(shopInfo(d)); else setGone(true);
  }, [phase, slug]);
  // The order's state, as the stall moves it on.
  useEffect(() => {
    if (!done) return;
    const read = async () => {
      let o: OrderView | null = null;
      if (LIVE) { const r = await fetch(`/api/orders?slug=${encodeURIComponent(slug)}&code=${done.code}&phone=${encodeURIComponent(done.phone)}`).catch(() => null); if (r?.ok) o = (await r.json()) as OrderView; }
      else { const x = useApp.getState().data.orders.find((y) => y.code === done.code); if (x) o = orderView(useApp.getState().data, x); }
      if (o && o.status !== done.status) setDone({ ...o, phone: done.phone });
    };
    void read();
    const id = setInterval(() => void read(), 30_000);
    return () => clearInterval(id);
  }, [done?.code, done?.status]);
  useEffect(() => { try { if (done) localStorage.setItem(`${KEY}:${slug}`, JSON.stringify(done)); else localStorage.removeItem(`${KEY}:${slug}`); } catch { /* private window */ } }, [done]);

  if (gone) return <div className="mx-auto max-w-[440px] px-4 pt-16"><Empty text={t.shop_gone} /></div>;
  if (!shop) return <div className="h-screen" aria-busy="true" />;
  const items = Object.entries(n).filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
  const fee = pickup ? 0 : shop.zones[f.zone] ?? 0;
  const total = sum(items, (i) => (shop.items.find((x) => x.id === i.id)?.price_kes ?? 0) * i.qty) + fee;
  const zones = Object.keys(shop.zones);
  const left = windowsLeft(day, now);
  const when: string = left.includes(f.window as Window) ? f.window : left[0] ?? 'asubuhi';
  const send = async () => {
    setError('');
    setBusy(true);
    try {
      const o = { ...f, window: when, items, day, pickup };
      if (LIVE) {
        const r = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, ...o }) });
        const x = (await r.json().catch(() => ({}))) as OrderView & { error?: string };
        if (!r.ok) throw new Error(x.error ?? t.try_again);
        setDone({ ...x, phone: f.phone });
      } else {
        const s = useApp.getState();
        const r = placeOrder(s.data, o);
        s.commit(r.data);
        setDone({ ...orderView(r.data, r.order), phone: f.phone });
      }
      window.scrollTo(0, 0);
    } catch (e) { setError(e instanceof Error ? (e.message === 'Failed to fetch' ? t.no_network : wordsOf(e, lang)) : t.try_again); } finally { setBusy(false); }
  };
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, pin: `${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}` })), () => setError(t.no_location), { timeout: 12_000 });
  return (
    <div className="deep min-h-[100dvh] bg-ground">
    <div className="lamp-top">
      <div className="mx-auto w-full max-w-[520px] px-4 pt-safe">
        <header className="relative z-10 flex min-h-[72px] items-center justify-between gap-3 pt-2">{done ? <Wordmark name={shop.name} brand={shop.brand_key} size={26} /> : <span />}<LangButton /></header>
        {!done && (
          <div className="-mt-8 grid justify-items-center text-center">
            <BigLogo name={shop.name} brand={shop.brand_key} className="arrive w-[min(70vw,280px)]" />
            <h1 className="arrive wide -mt-2 max-w-[16ch] text-[34px] font-extrabold leading-[1.05]">{t.order_hello}</h1>
          </div>
        )}
        <p className={cx('flex flex-wrap gap-x-4 gap-y-1 py-3 text-s16 text-dim', !done && 'justify-center')}>{shop.place && <span className="flex items-center gap-1.5"><MapPin size={16} />{shop.place}</span>}<span className="num flex items-center gap-1.5"><Clock size={16} />{shop.hours.open}–{shop.hours.close}</span></p>
      </div>
    </div>
    <div className="mx-auto w-full max-w-[520px] px-4 pb-36">
      {done ? (
        <div className="arrive mt-2 grid gap-4">
          <div>
            <p className="text-s16 text-dim">{t.order_got}</p>
            <p className="wide num text-[56px] font-extrabold leading-none tracking-[-0.04em]" data-testid="order-code">{done.code}</p>
          </div>
          {done.status === 'cancelled' ? <Pill tone="rot" className="justify-self-start">{t.st_cancelled}</Pill>
            : <Suspense fallback={<div className="h-64 rounded-stage bg-surface" />}><RouteTrack progress={ROAD[done.status] ?? 0} from={t.order_from} to={t.order_to} state={done.status === 'on_the_way' ? t.order_on_way : done.status === 'new' ? t.order_received : t[`st_${done.status}`]} /></Suspense>}
          <Card>
            <ul className="grid gap-2">{done.items.map((i) => <li key={i.label + i.qty} className="text-s16">{(lang === 'sw' ? i.sw : i.en) ?? `${i.qty} × ${i.label}`}</li>)}</ul>
            <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3"><span className="text-s16 text-dim">{t.total}</span><span className="narrow text-s28 font-extrabold">{kes(done.total_kes)}</span></div>
            <p className="mt-2 text-s14 text-dim">{t.order_pay_how}</p>
          </Card>
          <div className="grid gap-2">{shop.phone && <a href={waLink(shop.phone, `${done.code}`)} className="nm-btn nm-btn-hero nm-btn-outline text-s16"><WhatsAppIcon className="h-6 w-6" />{t.write_stall}</a>}<Btn tone="quiet" onClick={() => { setDone(null); setN({}); }}>{t.order_again}</Btn></div>
        </div>
      ) : (
        <>
          <H2 className="!mt-4">{t.order_pick}</H2>
          <div className="grid grid-cols-2 gap-2.5">
            {shop.items.map((i) => { const q = n[i.id] ?? 0; const name = lang === 'sw' ? i.name_sw : i.name_en; const full = `${name}, ${kindLabel(t, i.kind, i.qty)}`; const set = (v: number) => setN({ ...n, [i.id]: Math.max(0, Math.min(200, v)) }); return (
              <article key={i.id} className={cx('nm-card flex flex-col overflow-hidden !rounded-panel transition-colors duration-200', q > 0 && '!border-orange')}>
                <div className="plate grid h-[112px] place-items-center"><FruitArt k={artKey({ key: i.key, kind: 'fruit' }, i.kind)} size={82} className={cx('transition-transform duration-200', q > 0 && 'scale-110')} /></div>
                <div className="flex flex-1 flex-col px-3 pb-3">
                  <h3 className="truncate text-s16 font-bold leading-5">{name}</h3><p className="truncate text-s14 text-dim">{kindLabel(t, i.kind, i.qty)}</p>
                  <p className="narrow mt-1 text-s20 font-extrabold">{kes(i.price_kes)}</p>
                  {q > 0 ? (
                    <div className="mt-2.5 grid grid-cols-[48px_1fr_48px] items-center rounded-full bg-orange text-black" role="group" aria-label={full}>
                      <button aria-label={t.less(full)} onClick={() => set(q - 1)} className="press grid h-12 place-items-center"><Minus size={20} strokeWidth={2.6} /></button><span className="num text-center text-s20 font-extrabold" aria-live="polite">{q}</span><button aria-label={t.add_one(full)} onClick={() => set(q + 1)} className="press grid h-12 place-items-center"><Plus size={20} strokeWidth={2.6} /></button>
                    </div>
                  ) : <Btn tone="plain" className="mt-2.5 w-full" ariaLabel={t.add_one(full)} onClick={() => set(1)}><Plus size={18} className="text-accent" />{t.add}</Btn>}
                </div>
              </article>
            ); })}
          </div>
          {!!items.length && (
            <div className="mt-6 grid gap-4">
              <Segmented label={t.how_gets} value={pickup ? 'pickup' : 'delivery'} onChange={(v) => setPickup(v === 'pickup')} options={[{ value: 'pickup', label: t.pickup }, { value: 'delivery', label: t.delivery }]} />
              {!pickup && <>{!!zones.length && <Field label={t.zone} group><Chips label={t.zone} value={f.zone || null} onChange={(zone) => setF({ ...f, zone })} options={zones.map((z) => ({ value: z, label: `${z} · ${kes(shop.zones[z] ?? 0)}` }))} /></Field>}<Field label={t.landmark}><input className={inputCls} value={f.landmark} onChange={(e) => setF({ ...f, landmark: e.target.value })} /></Field><Btn tone="plain" onClick={locate}><MapPin size={18} />{f.pin ? t.location_added : t.add_location}</Btn></>}
              <div className="grid grid-cols-2 gap-3"><Field label={t.when}><input type="date" className={inputCls} min={first} max={addDays(today, 30)} value={day} onChange={(e) => setDay(e.target.value || first)} /></Field><Field label={t.time}><select className={inputCls} value={when} onChange={(e) => setF({ ...f, window: e.target.value })}>{left.map((w) => <option key={w} value={w}>{t[`w_${w}`]}</option>)}</select></Field></div>
              <Field label={t.your_name}><input autoComplete="name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label={t.your_phone}><input type="tel" autoComplete="tel" className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              <Field label={t.note}><input className={inputCls} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
              {error && <p role="alert" className="text-s16 font-semibold text-rot">{error}</p>}
            </div>
          )}
          <p className="mt-6 text-s14 text-dim">{t.order_privacy}</p>
          {!!items.length && <div className="sheet-in fixed inset-x-0 bottom-0 z-20 rounded-t-sheet border-t border-rule bg-[var(--surface-2)] px-4 pb-safe pt-3 shadow-3"><div className="mx-auto max-w-[488px] pb-3"><Btn big className="w-full" disabled={busy || f.name.trim().length < 2 || f.phone.trim().length < 9 || (!pickup && ((!f.landmark.trim() && !f.pin) || (!!zones.length && !f.zone)))} onClick={() => void send()}>{busy ? t.wait : `${t.send_order} · ${kes(total)}`}</Btn></div></div>}
        </>
      )}
    </div>
    </div>
  );
}
