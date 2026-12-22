// Orders (section 8 item 7): today and the coming days, what is unpaid, a new order in one sheet. A rider sees only their
// own stops, each with two big buttons (7.9).
import { useEffect, useMemo, useState } from 'react';
import { Banknote, Check, MapPin, PackageCheck, Phone, Plus, Truck } from 'lucide-react';
import {
  addDays, assignRider, createOrder, isOpen, isUnpaid, kes, payOrder, priceList, setOrderStatus, sum, waLink, windowTime, draftMessage, type Order, type OrderStatus, type PayMethod,
} from '@fruit/shared';
import { useApp, useCan, useDay, useUser } from '@/lib/store';
import { dayText, useBiz, useT, type Dict } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { MpesaIcon, WhatsAppIcon } from '@/components/ServiceIcons';
import { CustomerPicker } from '@/components/CustomerPicker';
import { Btn, Chips, Empty, Field, H2, List, Page, Pill, Row, Segmented, Sheet, Stepper, cx, inputCls, type Tone } from '@/components/ui';
import { tileName } from './Uza';

const ST_TONE: Record<OrderStatus, Tone> = { new: 'orange', packed: 'ripe', on_the_way: 'ripe', delivered: 'leaf', collected: 'leaf', cancelled: 'dim' };
export const dayName = (t: Dict, lang: 'en' | 'sw', day: string, today: string) => day === today ? t.today : day === addDays(today, 1) ? t.tomorrow : dayText(lang, day, { weekday: 'short', day: 'numeric', month: 'short' });
const mapLink = (o: Order) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(/-?\d+\.\d+,-?\d+\.\d+/.exec(o.address_text)?.[0] ?? [o.landmark, o.address_text, 'Kenya'].filter(Boolean).join(', '))}`;

export function Oda() {
  const user = useUser();
  return user?.role === 'delivery' ? <Rider /> : <Board />;
}

function Board() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const day = useDay();
  const [tab, setTab] = useState<'open' | 'unpaid' | 'done'>('open');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (!intent) return; if (intent === 'new') setAdding(true); else setOpen(intent); clearIntent(); }, [intent]);
  const name = (o: Order) => data.customers.find((c) => c.id === o.customer_id)?.name ?? o.code;
  const rows = useMemo(() => data.orders.filter((o) => (tab === 'open' ? isOpen(o) : tab === 'unpaid' ? isUnpaid(o) && !isOpen(o) : !isOpen(o))).sort((a, b) => (tab === 'done' ? -1 : 1) * (a.scheduled_for.localeCompare(b.scheduled_for) || windowTime(a.window).localeCompare(windowTime(b.window)))).slice(0, 60), [data.orders, tab]);
  const days = [...new Set(rows.map((o) => o.scheduled_for))];
  const unpaid = data.orders.filter((o) => isUnpaid(o) && !isOpen(o));
  return (
    <Page title={t.oda} back right={<Btn onClick={() => setAdding(true)}><Plus size={18} />{t.new_order}</Btn>}>
      <Segmented label={t.oda} value={tab} onChange={setTab} options={[{ value: 'open', label: t.or_open }, { value: 'unpaid', label: unpaid.length ? `${t.or_unpaid} (${unpaid.length})` : t.or_unpaid }, { value: 'done', label: t.or_done }]} />
      {tab === 'unpaid' && !!unpaid.length && <p className="narrow mt-4 text-s40 font-extrabold text-rot">{kes(sum(unpaid, (o) => o.total_kes))}</p>}
      {!rows.length && <div className="mt-4"><Empty text={tab === 'open' ? t.no_orders : tab === 'unpaid' ? t.no_unpaid : t.none_here} action={tab === 'open' ? <Btn onClick={() => setAdding(true)}>{t.first_order}</Btn> : undefined} /></div>}
      {days.map((d) => (
        <section key={d}>
          <H2><span className={d < day && tab === 'open' ? 'text-rot' : ''}>{dayName(t, lang, d, day)}{d < day && tab === 'open' ? ` · ${t.late}` : ''}</span></H2>
          <List>{rows.filter((o) => o.scheduled_for === d).map((o) => (
            <button key={o.id} onClick={() => setOpen(o.id)} className="flex min-h-[72px] w-full items-center gap-3 py-2 text-left">
              <span className="narrow w-12 shrink-0 text-s20 font-bold">{windowTime(o.window)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-s16 font-semibold">{name(o)}</span><span className="block truncate text-s14 text-dim">{o.code} · {o.items.map((i) => `${i.qty} × ${i.label}`).join(', ')}</span></span>
              <span className="shrink-0 text-right"><span className="narrow block text-s20 font-bold">{kes(o.total_kes)}</span><Pill tone={isUnpaid(o) && !isOpen(o) ? 'rot' : ST_TONE[o.status]}>{isUnpaid(o) && !isOpen(o) ? t.unpaid : t[`st_${o.status}`]}</Pill></span>
            </button>
          ))}</List>
        </section>
      ))}
      <OrderSheet id={open} onClose={() => setOpen(null)} />
      <NewOrder open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}

function OrderSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const day = useDay();
  const b = useBiz();
  const can = useCan();
  const [pay, setPay] = useState(false);
  const [sure, setSure] = useState(false);
  useEffect(() => { setPay(false); setSure(false); }, [id]);
  const o = data.orders.find((x) => x.id === id);
  if (!o) return null;
  const c = data.customers.find((x) => x.id === o.customer_id);
  const riders = data.staff.filter((s) => s.active && s.role === 'delivery');
  const next: Array<[OrderStatus, string]> = o.status === 'new' ? [['packed', t.pack_it]] : o.status === 'packed' ? (o.pickup ? [['collected', t.collected_it]] : [['on_the_way', t.send_it]]) : o.status === 'on_the_way' ? [['delivered', t.delivered_it]] : [];
  const msg = lang === 'sw' ? `Habari ${c?.name ?? ''}, oda yako ${o.code} kutoka ${b.name}: ${t[`st_${o.status}`].toLowerCase()}. Jumla ${kes(o.total_kes)}.` : `Hello ${c?.name ?? ''}, your order ${o.code} from ${b.name}: ${t[`st_${o.status}`].toLowerCase()}. Total ${kes(o.total_kes)}.`;
  return (
    <Sheet open onClose={onClose} title={`${o.code} · ${c?.name ?? ''}`} footer={
      <div className="grid gap-2">
        {next.map(([s, label]) => <Btn key={s} big onClick={() => { if (act((d, a) => setOrderStatus(d, a, o.id, s), t[`st_${s}`]) && !isOpen({ ...o, status: s }) && !isUnpaid(o)) onClose(); }}><PackageCheck size={22} />{label}</Btn>)}
        {isUnpaid(o) && <Btn big={!next.length} tone={next.length ? 'plain' : 'leaf'} onClick={() => setPay(!pay)}>{t.mark_paid}</Btn>}
        {pay && <div className="grid grid-cols-2 gap-2">{(['cash', 'mpesa'] as PayMethod[]).map((m) => <Btn key={m} tone="leaf" onClick={() => { if (act((d, a) => payOrder(d, a, o.id, m), t.payment_ok)) { setPay(false); onClose(); } }}>{m === 'cash' ? <Banknote size={20} /> : <span className="grid h-6 place-items-center rounded bg-white px-0.5"><MpesaIcon className="h-5 w-5" /></span>}{m === 'cash' ? t.cash : t.mpesa}</Btn>)}</div>}
      </div>}>
      <div className="flex items-center gap-2"><Pill tone={ST_TONE[o.status]}>{t[`st_${o.status}`]}</Pill><Pill tone={isUnpaid(o) ? 'rot' : 'leaf'}>{isUnpaid(o) ? (o.payment_status === 'on_credit' ? t.credit : t.unpaid) : t.paid}</Pill><span className="ml-auto text-s14 text-dim">{dayName(t, lang, o.scheduled_for, day)}, {windowTime(o.window)}</span></div>
      <div className="mt-3 divide-y divide-line border-y border-line">
        {o.items.map((i, k) => <Row key={k} title={`${i.qty} × ${i.label}`} value={kes(i.qty * i.price_kes)} />)}
        {o.fee_kes > 0 && <Row title={t.delivery_fee} value={kes(o.fee_kes)} />}
        <Row title={<b>{t.total}</b>} value={<span className="text-s28">{kes(o.total_kes)}</span>} />
      </div>
      <p className="mt-3 text-s16">{o.pickup ? t.pickup_long : [o.landmark, o.address_text].filter(Boolean).join(', ') || t.no_place}</p>
      {o.note && <p className="mt-1 text-s14 text-dim">{o.note}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {c?.phone && <a href={`tel:+${c.phone}`} className="press inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-line px-4 font-bold"><Phone size={18} />{t.call_short}</a>}
        {c?.phone && <a href={waLink(c.phone, msg)} target="_blank" rel="noreferrer" onClick={() => act((d, a) => draftMessage(d, a, { to_phone: c.phone, body: msg, purpose: 'order_update', customer_id: c.id }))} className="press inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-line px-4 font-bold"><WhatsAppIcon className="h-5 w-5" />{t.tell}</a>}
        {!o.pickup && <a href={mapLink(o)} target="_blank" rel="noreferrer" className="press inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-line px-4 font-bold"><MapPin size={18} />{t.map}</a>}
      </div>
      {can('assign') || can('orders') ? !o.pickup && isOpen(o) && !!riders.length && <Field label={t.rider} group className="mt-4"><Chips label={t.rider} value={o.rider_id ?? 'none'} onChange={(v) => act((d, a) => assignRider(d, a, o.id, v === 'none' ? null : v), t.saved)} options={[{ value: 'none', label: t.nobody }, ...riders.map((r) => ({ value: r.id, label: r.name.split(' ')[0] ?? r.name }))]} /></Field> : null}
      {isOpen(o) && <button onClick={() => (sure ? act((d, a) => setOrderStatus(d, a, o.id, 'cancelled'), t.st_cancelled) && onClose() : setSure(true))} className="mt-4 min-h-[48px] text-s16 font-bold text-rot">{sure ? t.cancel_sure : t.cancel_order}</button>}
    </Sheet>
  );
}

function NewOrder({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const b = useBiz();
  const today = useDay();
  const zones = Object.entries(b.settings.zone_fees);
  const [customer, setCustomer] = useState<string | null>(null);
  const [items, setItems] = useState<Record<string, number>>({});
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState('10:00');
  const [pickup, setPickup] = useState(true);
  const [zone, setZone] = useState<string | null>(null);
  const [landmark, setLandmark] = useState('');
  const [note, setNote] = useState('');
  if (!open) return null;
  const list = priceList(data);
  const fee = pickup ? 0 : b.settings.zone_fees[zone ?? ''] ?? 0;
  const total = sum(list, (i) => (items[i.id] ?? 0) * i.price_kes) + fee;
  const chosen = Object.entries(items).filter(([, n]) => n > 0);
  const close = () => { setCustomer(null); setItems({}); setDay(null); setNote(''); setLandmark(''); onClose(); };
  const save = () => {
    let code = '';
    if (act((d, a) => { const r = createOrder(d, a, { customer_id: customer!, items: chosen.map(([price_item_id, qty]) => ({ price_item_id, qty })), scheduled_for: day ?? today, window: time, pickup, fee_kes: fee, landmark: landmark || undefined, address_text: zone ?? undefined, note: note || undefined, placed_via: 'app' }); code = r.order.code; return r.data; })) { toast(t.order_saved(code)); close(); }
  };
  return (
    <Sheet open onClose={close} title={t.new_order} footer={<Btn big className="w-full" disabled={!customer || !chosen.length} onClick={save}>{t.save} · {kes(total)}</Btn>}>
      <div className="grid gap-5">
        <Field label={t.customer} group><CustomerPicker value={customer} onPick={setCustomer} /></Field>
        <Field label={t.what} group>
          <div className="divide-y divide-line border-y border-line">
            {list.map((i) => { const p = data.products.find((x) => x.id === i.product_id); const n = items[i.id] ?? 0; return (
              <div key={i.id} className="flex min-h-[60px] items-center gap-2 py-1.5"><FruitArt k={artKey(p ?? { key: null, kind: 'other' }, i.kind)} photo={p?.photo} size={34} /><span className="min-w-0 flex-1"><span className="block text-s16 font-semibold leading-tight">{tileName(t, { item: i, product: p }, lang)}</span><span className="block text-s14 text-dim">{kes(i.price_kes)}</span></span>{n ? <Stepper label={i.label} value={n} max={500} onChange={(v) => setItems({ ...items, [i.id]: v })} /> : <button aria-label={t.add_one(i.label)} onClick={() => setItems({ ...items, [i.id]: 1 })} className="press grid h-12 w-12 place-items-center rounded-xl border border-line"><Plus size={20} /></button>}</div>
            ); })}
          </div>
        </Field>
        <Field label={t.when} group>
          <Chips label={t.when} value={day === null || day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : 'other'} onChange={(v) => setDay(v === 'today' ? today : v === 'tomorrow' ? addDays(today, 1) : addDays(today, 2))} options={[{ value: 'today', label: t.today }, { value: 'tomorrow', label: t.tomorrow }, { value: 'other', label: t.another_day }]} />
          <div className="mt-2 grid grid-cols-2 gap-2">{day && day > addDays(today, 1) ? <input type="date" aria-label={t.date} className={inputCls} min={today} value={day} onChange={(e) => setDay(e.target.value || today)} /> : null}<input type="time" aria-label={t.time} className={inputCls} value={time} onChange={(e) => setTime(e.target.value || '10:00')} /></div>
        </Field>
        <Segmented label={t.how_gets} value={pickup ? 'pickup' : 'delivery'} onChange={(v) => setPickup(v === 'pickup')} options={[{ value: 'pickup', label: t.pickup }, { value: 'delivery', label: t.delivery, icon: <Truck size={18} /> }]} />
        {!pickup && <>{!!zones.length && <Field label={t.zone} group><Chips label={t.zone} value={zone} onChange={setZone} options={zones.map(([z, f]) => ({ value: z, label: `${z} · ${kes(f)}` }))} /></Field>}<Field label={t.landmark}><input className={inputCls} value={landmark} onChange={(e) => setLandmark(e.target.value)} /></Field></>}
        <Field label={t.note}><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

/** The rider's list: each stop with "Delivered" and "Paid", a call button and the map. */
function Rider() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const user = useUser()!;
  const day = useDay();
  const [paying, setPaying] = useState<string | null>(null);
  const mine = data.orders.filter((o) => o.rider_id === user.id && o.status !== 'cancelled');
  const stops = mine.filter((o) => isOpen(o) || (isUnpaid(o) && o.payment_status !== 'on_credit')).sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for) || windowTime(a.window).localeCompare(windowTime(b.window)));
  const done = mine.filter((o) => !isOpen(o) && o.scheduled_for === day).length;
  return (
    <Page title={t.my_stops} sub={t.stops_done(done)}>
      {!stops.length && <Empty text={t.no_stops} />}
      <div className="grid gap-4">
        {stops.map((o) => {
          const c = data.customers.find((x) => x.id === o.customer_id);
          const there = !isOpen(o);
          return (
            <article key={o.id} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-s14 text-dim">{o.code} · {dayName(t, lang, o.scheduled_for, day)}, {windowTime(o.window)}</p><h2 className="wide break-words text-s20 font-extrabold">{c?.name}</h2><p className="break-words text-s16">{[o.landmark, o.address_text].filter(Boolean).join(', ') || t.no_place}</p></div><span className={cx('narrow shrink-0 text-s28 font-extrabold', isUnpaid(o) ? 'text-rot' : 'text-leaf')}>{kes(o.total_kes)}</span></div>
              <p className="mt-1 text-s14 text-dim">{o.items.map((i) => `${i.qty} × ${i.label}`).join(', ')}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">{c?.phone && <a href={`tel:+${c.phone}`} className="press flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-line font-bold"><Phone size={18} />{t.call_short}</a>}<a href={mapLink(o)} target="_blank" rel="noreferrer" className="press flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-line font-bold"><MapPin size={18} />{t.map}</a></div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button disabled={there} onClick={() => act((d, a) => setOrderStatus(d, a, o.id, 'delivered'), t.st_delivered)} className="press flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl bg-orange text-s20 font-extrabold text-black disabled:opacity-40"><Check size={26} strokeWidth={3} />{t.arrived}</button>
                <button disabled={!isUnpaid(o)} onClick={() => setPaying(paying === o.id ? null : o.id)} className="press flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#3FB950] text-s20 font-extrabold text-black disabled:opacity-40"><Banknote size={26} />{isUnpaid(o) ? t.they_paid : t.paid}</button>
              </div>
              {paying === o.id && isUnpaid(o) && <div className="mt-2 grid grid-cols-2 gap-2">{(['cash', 'mpesa'] as PayMethod[]).map((m) => <Btn key={m} big tone="plain" onClick={() => { if (act((d, a) => payOrder(d, a, o.id, m), t.payment_ok)) setPaying(null); }}>{m === 'mpesa' && <span className="grid h-6 place-items-center rounded bg-white px-0.5"><MpesaIcon className="h-5 w-5" /></span>}{m === 'cash' ? t.cash : t.mpesa}</Btn>)}</div>}
            </article>
          );
        })}
      </div>
    </Page>
  );
}
