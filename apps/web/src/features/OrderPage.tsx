// The public page /o/<slug>, opened from the QR: prices, choose, day and place, send. No account and no PIN. On the
// live site it talks to /api/shop and /api/orders; before that it works on this phone's own book.
import { useEffect, useState } from 'react';
import { MapPin, Minus, Plus } from 'lucide-react';
import { addDays, businessDay, kes, orderView, placeOrder, shopInfo, sum, waLink, WriteError, type OrderView, type Shop } from '@fruit/shared';
import { useApp } from '@/lib/store';
import { useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { FruitArt, artKey } from '@/brand/fruits';
import { Wordmark } from '@/brand/Logo';
import { WhatsAppIcon } from '@/components/ServiceIcons';
import { Btn, Card, Chips, Empty, Field, H2, Pill, Segmented, cx, inputCls } from '@/components/ui';
import { LangButton } from './Lock';
import { kindLabel } from './Onboarding';

const KEY = 'fruit:my-order';
export function OrderPage() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const phase = useApp((s) => s.phase);
  const slug = decodeURIComponent(window.location.pathname.split('/')[2] ?? '');
  const [shop, setShop] = useState<Shop | null>(null);
  const [gone, setGone] = useState(false);
  const [n, setN] = useState<Record<string, number>>({});
  const [f, setF] = useState({ name: '', phone: '', landmark: '', note: '', window: 'asubuhi', zone: '', pin: '' });
  const [day, setDay] = useState(businessDay(new Date()));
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
      else { const x = useApp.getState().data.orders.find((y) => y.code === done.code); if (x) o = orderView(x); }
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
  const today = businessDay(new Date());
  const send = async () => {
    setError('');
    setBusy(true);
    try {
      const o = { ...f, items, day, pickup };
      if (LIVE) {
        const r = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, ...o }) });
        const x = (await r.json().catch(() => ({}))) as OrderView & { error?: string };
        if (!r.ok) throw new Error(x.error ?? t.try_again);
        setDone({ ...x, phone: f.phone });
      } else {
        const s = useApp.getState();
        const r = placeOrder(s.data, o);
        s.commit(r.data);
        setDone({ ...orderView(r.order), phone: f.phone });
      }
      window.scrollTo(0, 0);
    } catch (e) { setError(e instanceof WriteError || e instanceof Error ? (e.message === 'Failed to fetch' ? t.no_network : e.message) : t.try_again); } finally { setBusy(false); }
  };
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, pin: `${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}` })), () => setError(t.no_location), { timeout: 12_000 });
  return (
    <div className="mx-auto w-full max-w-[520px] px-4 pb-32 pt-safe">
      <header className="flex items-center justify-between gap-3 pt-4"><Wordmark name={shop.name} brand={shop.brand_key} size={28} /><LangButton /></header>
      <p className="mt-1 text-s16 text-dim">{[shop.place, `${shop.hours.open}–${shop.hours.close}`].filter(Boolean).join(' · ')}</p>
      {done ? (
        <Card className="mt-5">
          <p className="text-s16 text-dim">{t.order_got}</p>
          <p className="narrow text-s64 font-extrabold" data-testid="order-code">{done.code}</p>
          <div className="mt-1 flex items-center gap-2"><Pill tone={done.status === 'cancelled' ? 'rot' : done.status === 'new' ? 'orange' : 'leaf'}>{t[`st_${done.status}`]}</Pill><span className="text-s16 font-bold">{kes(done.total_kes)}</span></div>
          <p className="mt-3 text-s16">{done.items.map((i) => `${i.qty} × ${i.label}`).join(', ')}</p>
          <p className="mt-3 text-s16 text-dim">{t.order_pay_how}</p>
          <div className="mt-4 grid gap-2">{shop.phone && <a href={waLink(shop.phone, `${done.code}`)} className="press flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-line font-bold"><WhatsAppIcon className="h-6 w-6" />{t.write_stall}</a>}<Btn tone="quiet" onClick={() => { setDone(null); setN({}); }}>{t.order_again}</Btn></div>
        </Card>
      ) : (
        <>
          <H2>{t.what}</H2>
          <div className="divide-y divide-line border-y border-line">
            {shop.items.map((i) => { const q = n[i.id] ?? 0; const name = lang === 'sw' ? i.name_sw : i.name_en; const set = (v: number) => setN({ ...n, [i.id]: Math.max(0, Math.min(200, v)) }); return (
              <div key={i.id} className="flex min-h-[72px] items-center gap-3 py-2"><FruitArt k={artKey({ key: i.key, kind: 'fruit' }, i.kind)} size={44} /><span className="min-w-0 flex-1"><span className="block text-s16 font-bold leading-tight">{name}</span><span className="block text-s14 text-dim">{kindLabel(t, i.kind, i.qty)}</span><span className="narrow block text-s20 font-bold">{kes(i.price_kes)}</span></span>
                {q > 0 && <><button aria-label={t.less(name)} onClick={() => set(q - 1)} className="press grid h-12 w-12 place-items-center rounded-xl border border-line"><Minus size={20} /></button><span className="narrow w-8 text-center text-s20 font-extrabold">{q}</span></>}
                <button aria-label={t.add_one(name)} onClick={() => set(q + 1)} className={cx('press grid h-12 w-12 place-items-center rounded-xl', q ? 'bg-orange text-black' : 'border border-line')}><Plus size={20} /></button></div>
            ); })}
          </div>
          {!!items.length && (
            <div className="mt-6 grid gap-4">
              <Segmented label={t.how_gets} value={pickup ? 'pickup' : 'delivery'} onChange={(v) => setPickup(v === 'pickup')} options={[{ value: 'pickup', label: t.pickup }, { value: 'delivery', label: t.delivery }]} />
              {!pickup && <>{!!zones.length && <Field label={t.zone} group><Chips label={t.zone} value={f.zone || null} onChange={(zone) => setF({ ...f, zone })} options={zones.map((z) => ({ value: z, label: `${z} · ${kes(shop.zones[z] ?? 0)}` }))} /></Field>}<Field label={t.landmark}><input className={inputCls} value={f.landmark} onChange={(e) => setF({ ...f, landmark: e.target.value })} /></Field><Btn tone="plain" onClick={locate}><MapPin size={18} />{f.pin ? t.location_added : t.add_location}</Btn></>}
              <div className="grid grid-cols-2 gap-3"><Field label={t.when}><input type="date" className={inputCls} min={today} max={addDays(today, 30)} value={day} onChange={(e) => setDay(e.target.value || today)} /></Field><Field label={t.time}><select className={inputCls} value={f.window} onChange={(e) => setF({ ...f, window: e.target.value })}>{(['asubuhi', 'mchana', 'jioni'] as const).map((w) => <option key={w} value={w}>{t[`w_${w}`]}</option>)}</select></Field></div>
              <Field label={t.your_name}><input autoComplete="name" className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label={t.your_phone}><input type="tel" autoComplete="tel" className={inputCls} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
              <Field label={t.note}><input className={inputCls} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
              {error && <p role="alert" className="text-s16 font-semibold text-rot">{error}</p>}
            </div>
          )}
          <p className="mt-6 text-s14 text-dim">{t.order_privacy}</p>
          {!!items.length && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-ground px-4 pb-safe pt-3"><div className="mx-auto max-w-[488px] pb-3"><Btn big className="w-full" disabled={busy || f.name.trim().length < 2 || f.phone.trim().length < 9 || (!pickup && !f.landmark.trim() && !f.pin)} onClick={() => void send()}>{busy ? t.wait : `${t.send_order} · ${kes(total)}`}</Btn></div></div>}
        </>
      )}
    </div>
  );
}
