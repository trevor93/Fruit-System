// Today (section 8 item 1): the money on the counter, what must sell today, the most urgent alert, orders due now and
// tomorrow's buying plan.
import { useMemo, useState } from 'react';
import { AlarmClock, AlertTriangle, ArrowDown, ArrowUp, ChevronRight, Circle, CircleCheck, Info, Lock as LockIcon, ShoppingBasket, Store, Trash2 } from 'lucide-react';
import { addDays, alerts, bought, businessDay, buyingPlan, dayMoney, hourOf, isOpen, kes, liveSales, num, occurrences, repeatWords, ringsFor, sellToday, soldBy, sum, units, windowTime, type Alert, type SellToday } from '@fruit/shared';
import { useApp, useCan, useDay, useUser, type Screen } from '@/lib/store';
import { pick, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { MarkdownSheet } from '@/components/BatchSheets';
import { useLinks } from '@/components/Chrome';
import { MpesaIcon } from '@/components/ServiceIcons';
import { Btn, H2, Lamp, List, Page, Pill, Row, cx } from '@/components/ui';

export function AlertRow({ a }: { a: Alert }) {
  const go = useApp((s) => s.go);
  const I = a.severity === 'info' ? Info : AlertTriangle;
  return (
    <button onClick={() => go(a.go as Screen)} className="flex min-h-[64px] w-full items-center gap-3 py-2.5 text-left">
      <span className={cx('nm-disc h-10 w-10', a.severity === 'alarm' ? 'nm-tone-danger' : a.severity === 'warn' ? 'nm-tone-warning' : 'nm-tone-neutral')}><I size={19} /></span>
      <span className="min-w-0 flex-1"><span className="block break-words text-s16 font-bold leading-snug">{a.title}</span>{a.body && <span className="block break-words text-s14 text-dim">{a.body}</span>}</span>
      <ChevronRight size={18} className="shrink-0 text-dim" />
    </button>
  );
}
export function useAlerts(): Alert[] {
  const data = useApp((s) => s.data);
  const lang = useApp((s) => s.lang);
  const minute = useApp((s) => Math.floor(s.now / 60_000));
  const owner = useUser()?.role === 'owner';
  const refused = useApp((s) => s.refused);
  const t = useT();
  const open = useLinks().map((l) => l.s).join();
  // Only what this person can open and do something about.
  return useMemo(() => [
    ...(refused.length ? [{ key: 'refused', severity: 'alarm' as const, title: t.refused_n(refused.length), body: refused[0]!.reason, go: 'arifa' }] : []),
    ...alerts(data, new Date(minute * 60_000), lang, owner).filter((a) => open.split(',').includes(a.go)),
  ], [data, lang, minute, owner, refused, open]);
}

export function Leo() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const go = useApp((s) => s.go);
  const now = useApp((s) => s.now);
  const day = useDay();
  const user = useUser();
  const can = useCan();
  const all = useAlerts();
  const [mark, setMark] = useState<SellToday | null>(null);
  const m = useMemo(() => dayMoney(data, day, can('see_profit') ? null : user?.id ?? null), [data, day, user?.id]);
  const total = m.cash + m.mpesa + m.credit;
  const sell = useMemo(() => sellToday(data, day).slice(0, 8), [data, day]);
  const evening = hourOf(now) >= 16 || hourOf(now) < 9;
  const planDay = hourOf(now) >= 12 ? addDays(day, 1) : day;
  const plan = useMemo(() => (can('buy') && evening ? buyingPlan(data, planDay) : null), [data, planDay, evening]);
  const orders = data.orders.filter((o) => isOpen(o) && o.scheduled_for <= day).sort((a, b) => windowTime(a.window).localeCompare(windowTime(b.window)));
  const booked = useMemo(() => occurrences(ringsFor(data, user?.id ?? null), day, addDays(day, 1)).filter((o) => !o.done).filter((o, i, xs) => xs.findIndex((x) => x.event.id === o.event.id) === i).slice(0, 3), [data.calendar_events, day, user?.id]);
  const strip = all.filter((a) => a.go !== 'stoo' || a.severity !== 'warn').slice(0, 2);
  const parts = [{ k: t.cash, v: m.cash, c: 'var(--orange)' }, { k: t.mpesa, v: m.mpesa, c: 'var(--leaf)', icon: <MpesaIcon className="h-4 w-4" /> }, { k: t.credit, v: m.credit, c: 'repeating-linear-gradient(135deg, var(--rot) 0 3px, transparent 3px 6px)' }];
  const steps = [
    { done: data.purchases.length > 0, label: t.first_purchase, s: 'nunua' as Screen, need: can('buy') }, { done: data.sales.length > 0, label: t.first_sale, s: 'uza' as Screen, need: can('sell') },
    { done: data.staff.length > 1, label: t.first_staff, s: 'wafanyakazi' as Screen, need: can('staff_admin') }, { done: data.customers.length > 0, label: t.first_customer, s: 'wateja' as Screen, need: can('customers') },
    { done: data.compliance_items.some((c) => c.last_done_on), label: t.first_licence, s: 'leseni' as Screen, need: can('compliance') },
  ].filter((x) => x.need);
  const setup = can('settings') && steps.some((x) => !x.done) && data.sales.length < 30;

  const mine = can('see_profit') ? null : user?.id ?? null;
  const minute = Math.floor(now / 60_000);
  const before = useMemo(() => soldBy(data, minute * 60_000 - 7 * 86_400_000, mine), [data.sales, minute, mine]);
  // The day so far, hour by hour, from the first hour of trade to this one.
  const hours = useMemo(() => {
    const h = Array.from({ length: 24 }, () => 0);
    const start = data.businesses[0]?.business_day_start;
    for (const s of liveSales(data.sales.slice(-400))) if (businessDay(s.created_at, start) === day && (!mine || s.staff_id === mine)) h[hourOf(s.created_at)]! += s.amount_kes;
    const first = h.findIndex((x) => x > 0);
    return first < 0 ? [] : h.slice(first, Math.max(first + 6, hourOf(now) + 1)).map((v, i) => ({ h: first + i, v }));
  }, [data.sales, day, mine, hourOf(now)]);
  const top = Math.max(1, ...hours.map((x) => x.v));
  const lastWeek = new Date(`${addDays(day, -7)}T12:00:00+03:00`).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { weekday: lang === 'sw' ? 'long' : 'short', timeZone: 'Africa/Nairobi' });
  const hour = hourOf(now);
  const hello = hour < 12 ? t.good_morning : hour < 17 ? t.good_afternoon : t.good_evening;

  return (
    <Page title={`${hello}, ${user?.name.split(' ')[0] ?? ''}`} sub={new Date(`${day}T12:00:00+03:00`).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { weekday: 'long', day: 'numeric', month: 'long' })}>
      {can('see_money') && <Lamp label={t.sold_today} value={total} testId="today-total" right={hours.length > 0 && (
        <div className="flex h-14 shrink-0 items-end gap-[3px] pb-1" aria-hidden>{hours.map((x, i) => <i key={x.h} className={cx('grow block w-[5px] rounded-full bg-orange', x.h !== hour && 'opacity-50')} style={{ height: `${Math.max(8, (x.v / top) * 100)}%`, animationDelay: `${i * 25}ms` }} />)}</div>)}>
        {total === 0 ? <p className="mt-2 text-s16 text-dim">{t.no_sales_yet}</p> : before > 0 && (
          <p className="mt-2 flex items-start gap-1.5 text-s14 font-medium [&>svg]:mt-0.5 [&>svg]:shrink-0">{total === before ? null : total > before ? <ArrowUp size={16} strokeWidth={2.6} className="text-leaf" /> : <ArrowDown size={16} strokeWidth={2.6} className="text-ripe" />}{total === before ? t.same_as_last(lastWeek) : total > before ? t.more_than_last(kes(total - before), lastWeek) : t.less_than_last(kes(before - total), lastWeek)}</p>
        )}
        {total > 0 && <div className="mt-4 flex h-2.5 gap-[3px]" aria-hidden>{parts.filter((p) => p.v > 0).map((p) => <i key={p.k} className="min-w-[6px] rounded-full" style={{ width: `${(p.v / total) * 100}%`, background: p.c }} />)}</div>}
        <dl className="mt-3 grid grid-cols-3 gap-2">
          {parts.map((p) => <div key={p.k}><dt className="flex items-center gap-1.5 text-s14 text-dim">{p.icon ?? <i className="h-2.5 w-2.5 rounded-full" style={{ background: p.c }} />}{p.k}</dt><dd className="narrow text-s20 font-extrabold">{num(p.v)}</dd></div>)}
        </dl>
      </Lamp>}

      <div className="mt-4 grid grid-cols-4 gap-2">
        {([['uza', t.qa_sell, ShoppingBasket, can('sell')], ['nunua', t.nunua, Store, can('buy')], ['upotevu', t.upotevu, Trash2, can('spoil')], ['funga', t.close_short, LockIcon, can('close_own')]] as const).filter((x) => x[3]).map(([s, label, I], i) => (
          <button key={s} onClick={() => go(s)} className={cx('press flex min-h-[80px] flex-col items-center justify-center gap-1.5 rounded-panel text-[15px] font-bold', i === 0 ? 'bg-orange text-black shadow-2' : 'nm-card !rounded-panel')}><I size={24} className={i === 0 ? '' : 'text-accent'} /><span className="max-w-full truncate px-1">{label}</span></button>
        ))}
      </div>

      {setup && (
        <>
          <H2>{t.getting_started}</H2>
          <List>{steps.map((x) => <Row key={x.s} icon={x.done ? <CircleCheck size={22} className="text-leaf" /> : <Circle size={22} className="text-dim" />} title={<span className={x.done ? 'text-dim line-through' : ''}>{x.label}</span>} onClick={() => go(x.s)} />)}</List>
        </>
      )}

      {!!strip.length && (
        <>
          <H2 right={all.length > strip.length ? <button onClick={() => go('arifa')} className="min-h-[44px] min-w-[44px] text-right text-s14 font-bold text-accent">{t.more_n(all.length - strip.length)}</button> : undefined}>{t.needs_you}</H2>
          <List>{strip.map((a) => <AlertRow key={a.key} a={a} />)}</List>
        </>
      )}

      {!!booked.length && (
        <>
          <H2 right={<button onClick={() => go('kalenda')} className="min-h-[44px] min-w-[44px] text-right text-s14 font-bold text-accent">{t.kalenda}</button>}>{t.ev_next}</H2>
          <List>{booked.map((o) => <Row key={o.event.id} icon={<span className="nm-disc h-10 w-10"><AlarmClock size={19} /></span>} title={o.event.title} sub={[o.on === day ? t.today : t.tomorrow, repeatWords(o.event, lang)].filter(Boolean).join(' · ')} value={o.at ?? undefined} onClick={() => go('kalenda', o.on)} />)}</List>
        </>
      )}

      {!!sell.length && (
        <>
          <H2>{t.sell_today}</H2>
          <div className="no-bar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
            {sell.map((s) => {
              const p = data.products.find((x) => x.id === s.batch.product_id)!;
              const md = s.batch.markdown_unit_kes_milli;
              return (
                <article key={s.batch.id} className="nm-card flex w-[164px] shrink-0 snap-start scroll-ml-4 flex-col overflow-hidden !rounded-panel">
                  <div className="plate relative grid h-[104px] place-items-center"><FruitArt k={artKey(p)} photo={p.photo} size={72} /><Pill tone={s.days <= 0 ? 'rot' : 'ripe'} className="absolute left-2 top-2">{s.days < 0 ? t.past_day : s.days === 0 ? t.last_day : t.days_left(s.days)}</Pill></div>
                  <div className="flex flex-1 flex-col px-3 pb-3">
                    <h3 className="truncate text-s16 font-bold">{pick(lang, p)}</h3>
                    <p className="text-s14 text-dim">{t.left_n(units(s.units, p.stock_unit))}{md ? ` · ${t.marked_down}` : ''}</p>
                    {can('markdown') ? <Btn tone={md ? 'plain' : 'primary'} onClick={() => setMark(s)} className="mt-3 w-full !px-2">{md ? t.change : t.mark_down}</Btn> : <Btn tone="plain" onClick={() => go('uza')} className="mt-3 w-full">{t.qa_sell}</Btn>}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {!!orders.length && (
        <>
          <H2 right={<button onClick={() => go('oda')} className="min-h-[44px] min-w-[44px] text-right text-s14 font-bold text-accent">{t.see_all}</button>}>{t.orders_today}</H2>
          <List>{orders.slice(0, 3).map((o) => <Row key={o.id} title={data.customers.find((c) => c.id === o.customer_id)?.name ?? o.code} sub={`${windowTime(o.window)} · ${o.code} · ${t[`st_${o.status}`]}`} value={kes(o.total_kes)} onClick={() => go('oda', o.id)} />)}</List>
        </>
      )}

      {plan && !!plan.lines.length && (
        <>
          <H2 right={<button onClick={() => go('nunua')} className="min-h-[44px] min-w-[44px] text-right text-s14 font-bold text-accent">{t.nunua}</button>}>{planDay === day ? t.plan_today : t.plan_tomorrow}</H2>
          <List>{plan.lines.slice(0, 6).map((l) => { const p = data.products.find((x) => x.id === l.product_id)!; return <Row key={l.product_id} icon={<FruitArt k={artKey(p)} photo={p.photo} size={34} />} title={pick(lang, p)} sub={bought(data, l, lang)} value={can('see_costs') && l.cost_kes ? kes(l.cost_kes) : undefined} />; })}</List>
          {can('see_costs') && <p className="mt-2 text-right text-s14 text-dim">{t.about(kes(sum(plan.lines, (l) => l.cost_kes ?? 0)))}</p>}
        </>
      )}
      {total > 0 && !sell.length && !strip.length && !setup && <p className="mt-6 text-s16 text-dim">{t.all_clear}</p>}
      <MarkdownSheet batch={mark?.batch ?? null} advice={mark?.advice} onClose={() => setMark(null)} />
    </Page>
  );
}
