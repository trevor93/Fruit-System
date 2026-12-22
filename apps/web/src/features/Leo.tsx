// Today (section 8 item 1): the money on the counter, what must sell today, the most urgent alert, orders due now and
// tomorrow's buying plan.
import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, Circle, CircleCheck, Info, Lock as LockIcon, ShoppingBasket, Store, Trash2 } from 'lucide-react';
import { addDays, alerts, buyingPlan, dayMoney, hourOf, isOpen, kes, num, packs, sellToday, sum, units, windowTime, type Alert, type SellToday } from '@fruit/shared';
import { useApp, useCan, useDay, useUser, type Screen } from '@/lib/store';
import { pick, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { MarkdownSheet } from '@/components/BatchSheets';
import { MpesaIcon } from '@/components/ServiceIcons';
import { Btn, H2, List, Page, Row, cx } from '@/components/ui';

export function AlertRow({ a }: { a: Alert }) {
  const go = useApp((s) => s.go);
  const I = a.severity === 'info' ? Info : AlertTriangle;
  return (
    <button onClick={() => go(a.go as Screen)} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left">
      <I size={22} className={cx('shrink-0', a.severity === 'alarm' ? 'text-rot' : a.severity === 'warn' ? 'text-ripe' : 'text-dim')} />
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
  return useMemo(() => alerts(data, new Date(minute * 60_000), lang, owner), [data, lang, minute, owner]);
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
  const sell = useMemo(() => sellToday(data, day).slice(0, 4), [data, day]);
  const evening = hourOf(now) >= 16 || hourOf(now) < 9;
  const planDay = hourOf(now) >= 12 ? addDays(day, 1) : day;
  const plan = useMemo(() => (can('buy') && evening ? buyingPlan(data, planDay) : null), [data, planDay, evening]);
  const orders = data.orders.filter((o) => isOpen(o) && o.scheduled_for <= day).sort((a, b) => windowTime(a.window).localeCompare(windowTime(b.window)));
  const strip = all.filter((a) => a.go !== 'stoo' || a.severity !== 'warn').slice(0, 2);
  const parts = [{ k: t.cash, v: m.cash, c: 'var(--orange)' }, { k: t.mpesa, v: m.mpesa, c: 'var(--leaf)', icon: <MpesaIcon className="h-4 w-4" /> }, { k: t.credit, v: m.credit, c: 'repeating-linear-gradient(135deg, var(--rot) 0 3px, transparent 3px 6px)' }];
  const steps = [
    { done: data.purchases.length > 0, label: t.first_purchase, s: 'nunua' as Screen, need: can('buy') }, { done: data.sales.length > 0, label: t.first_sale, s: 'uza' as Screen, need: can('sell') },
    { done: data.staff.length > 1, label: t.first_staff, s: 'wafanyakazi' as Screen, need: can('staff_admin') }, { done: data.customers.length > 0, label: t.first_customer, s: 'wateja' as Screen, need: can('customers') },
    { done: data.compliance_items.some((c) => c.last_done_on), label: t.first_licence, s: 'leseni' as Screen, need: can('compliance') },
  ].filter((x) => x.need);
  const setup = can('settings') && steps.some((x) => !x.done) && data.sales.length < 30;

  return (
    <Page title={t.tab_leo} sub={new Date(`${day}T12:00:00+03:00`).toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-KE', { weekday: 'long', day: 'numeric', month: 'long' })}>
      <section aria-label={t.sold_today}>
        <div className="narrow text-s64 font-extrabold" data-testid="today-total"><span className="mr-1 align-top text-s28 text-dim">KSh</span>{num(total)}</div>
        {total > 0 && <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded" aria-hidden>{parts.filter((p) => p.v > 0).map((p) => <i key={p.k} style={{ width: `${(p.v / total) * 100}%`, background: p.c }} />)}</div>}
        <dl className="mt-3 grid grid-cols-3 gap-2">
          {parts.map((p) => <div key={p.k}><dt className="flex items-center gap-1.5 text-s14 text-dim">{p.icon ?? <i className="h-2.5 w-2.5 rounded-sm" style={{ background: p.c }} />}{p.k}</dt><dd className="narrow text-s20 font-bold">{num(p.v)}</dd></div>)}
        </dl>
        {total === 0 && <p className="mt-1 text-s16 text-dim">{t.no_sales_yet}</p>}
      </section>

      <div className="mt-5 grid grid-cols-4 gap-2">
        {([['uza', t.qa_sell, ShoppingBasket, can('sell')], ['nunua', t.nunua, Store, can('buy')], ['upotevu', t.qa_spoiled, Trash2, can('spoil')], ['funga', t.close_short, LockIcon, can('close_own')]] as const).filter((x) => x[3]).map(([s, label, I], i) => (
          <button key={s} onClick={() => go(s)} className={cx('press flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-2xl text-s14 font-bold', i === 0 ? 'bg-orange text-black' : 'border border-line bg-surface')}><I size={22} className={i === 0 ? '' : 'text-accent'} /><span className="max-w-full truncate px-1">{label}</span></button>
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
          <H2 right={all.length > strip.length ? <button onClick={() => go('arifa')} className="min-h-[44px] text-s14 font-bold text-accent">{t.more_n(all.length - strip.length)}</button> : undefined}>{t.needs_you}</H2>
          <List>{strip.map((a) => <AlertRow key={a.key} a={a} />)}</List>
        </>
      )}

      {!!sell.length && (
        <>
          <H2>{t.sell_today}</H2>
          <List>
            {sell.map((s) => {
              const p = data.products.find((x) => x.id === s.batch.product_id)!;
              const md = s.batch.markdown_unit_kes_milli;
              return (
                <div key={s.batch.id} className="flex items-center gap-3 py-2">
                  <FruitArt k={artKey(p)} photo={p.photo} size={42} />
                  <span className="min-w-0 flex-1"><span className="block text-s16 font-bold">{pick(lang, p)} · {units(s.units, p.stock_unit)}</span><span className={cx('block text-s14', s.days <= 0 ? 'text-rot' : 'text-ripe')}>{s.days < 0 ? t.past_day : s.days === 0 ? t.last_day : t.days_left(s.days)}{md ? ` · ${t.marked_down}` : ''}</span></span>
                  {can('markdown') ? <Btn tone={md ? 'plain' : 'primary'} onClick={() => setMark(s)} className="shrink-0">{md ? t.change : t.mark_down}</Btn> : <Btn tone="plain" onClick={() => go('uza')}>{t.qa_sell}</Btn>}
                </div>
              );
            })}
          </List>
        </>
      )}

      {!!orders.length && (
        <>
          <H2 right={<button onClick={() => go('oda')} className="min-h-[44px] text-s14 font-bold text-accent">{t.see_all}</button>}>{t.orders_today}</H2>
          <List>{orders.slice(0, 3).map((o) => <Row key={o.id} title={data.customers.find((c) => c.id === o.customer_id)?.name ?? o.code} sub={`${o.code} · ${windowTime(o.window)} · ${t[`st_${o.status}`]}`} value={kes(o.total_kes)} onClick={() => go('oda', o.id)} />)}</List>
        </>
      )}

      {plan && !!plan.lines.length && (
        <>
          <H2 right={<button onClick={() => go('nunua')} className="min-h-[44px] text-s14 font-bold text-accent">{t.nunua}</button>}>{planDay === day ? t.plan_today : t.plan_tomorrow}</H2>
          <List>{plan.lines.slice(0, 6).map((l) => { const p = data.products.find((x) => x.id === l.product_id)!; return <Row key={l.product_id} icon={<FruitArt k={artKey(p)} photo={p.photo} size={34} />} title={pick(lang, p)} sub={packs(l.packs, l.pack, lang)} value={can('see_costs') && l.cost_kes ? kes(l.cost_kes) : undefined} />; })}</List>
          {can('see_costs') && <p className="mt-2 text-right text-s14 text-dim">{t.about(kes(sum(plan.lines, (l) => l.cost_kes ?? 0)))}</p>}
        </>
      )}
      {total > 0 && !sell.length && !strip.length && !setup && <p className="mt-6 text-s16 text-dim">{t.all_clear}</p>}
      <MarkdownSheet batch={mark?.batch ?? null} advice={mark?.advice} onClose={() => setMark(null)} />
    </Page>
  );
}
