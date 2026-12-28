// Reports (section 7.12), for the owner: money, what it cost, what was lost, and which fruit earns it.
import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { addDays, debtors, kes, num, periodDays, report, reportCsv, sum, supplierBalances, units, type ItemKind } from '@fruit/shared';
import { useApp, useDay } from '@/lib/store';
import { dayText, pick, useBiz, useT } from '@/i18n';
import { saveFile } from '@/lib/file';
import { Btn, Card, Empty, H2, Lamp, List, Page, Row, Segmented, cx, inputCls } from '@/components/ui';
import { DayBars, HourStrip, NameBars } from '@/components/Charts';

export function Ripoti() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const b = useBiz();
  const today = useDay();
  const [p, setP] = useState<'today' | 'week' | 'month' | 'custom'>('week');
  const [range, setRange] = useState({ from: addDays(today, -13), to: today });
  const span = p === 'custom' ? range : periodDays(p, today);
  const r = useMemo(() => report(data, span.from, span.to), [data, span.from, span.to]);
  const date = (d: string, o?: Intl.DateTimeFormatOptions) => dayText(lang, d, o);
  const prod = (id: string) => data.products.find((x) => x.id === id);
  const earns = r.products.filter((x) => x.revenue > 0);
  const spoils = [...r.products].filter((x) => x.spoiled > 0).sort((x, y) => y.spoiled_kes - x.spoiled_kes);
  // Cups are made as they sell, so an empty counter says nothing about them.
  const out = r.products.filter((x) => x.stockout_days > 0 && prod(x.product_id)?.kind === 'fruit').sort((x, y) => y.stockout_days - x.stockout_days);
  const kinds = Object.entries(r.by_kind).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0)) as Array<[ItemKind | 'order', number]>;
  const debt = useMemo(() => debtors(data.customers, data.credit_ledger, today), [data, today]);
  const owed = [...supplierBalances(data.supplier_ledger).values()].filter((x) => x > 0);
  const title = `${date(span.from, { day: 'numeric', month: 'long' })}${span.from === span.to ? '' : ` – ${date(span.to, { day: 'numeric', month: 'long', year: 'numeric' })}`}`;
  return (
    <Page title={t.ripoti} back>
      <Segmented className="no-print" label={t.period} value={p} onChange={setP} options={[{ value: 'today', label: t.today }, { value: 'week', label: t.week }, { value: 'month', label: t.month }, { value: 'custom', label: t.dates }]} />
      {p === 'custom' && <div className="no-print mt-2 grid grid-cols-2 gap-2"><input type="date" aria-label={t.from} className={inputCls} max={range.to} value={range.from} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /><input type="date" aria-label={t.to} className={inputCls} min={range.from} max={today} value={range.to} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></div>}
      <div className="hidden print:block"><h1 className="text-s28 font-extrabold">{b.name}</h1><p>{[b.market_name, b.stall_no, b.phone].filter(Boolean).join(', ')}</p><p className="font-bold">{t.statement}</p></div>
      <p className="mt-4 text-s14 text-dim">{title}</p>
      {!r.count && !r.spoiled_kes && !r.expenses ? <div className="mt-3"><Empty text={t.nothing_period} /></div> : (
        <>
          <Lamp label={r.costs_known ? t.profit : t.profit_so_far} value={r.profit} bad={r.profit < 0} testId="profit" className="mt-2" foot={!r.costs_known && <span className="text-s14 text-ripe">{t.costs_missing}</span>} />
          <dl className="mt-3 divide-y divide-line border-y border-line">
            {([[t.sales, r.revenue, t.n_sales(r.count)], [t.cost_sold, -r.cost_sold, ''], [r.cost_lost < 0 ? t.found_fruit : t.lost_fruit, -r.cost_lost, [r.spoiled_kes ? `${t.upotevu} ${num(r.spoiled_kes)}` : '', r.missing_kes > 0 ? `${t.missing} ${num(r.missing_kes)}` : r.missing_kes < 0 ? `${t.found_short} ${num(-r.missing_kes)}` : '', r.given_kes ? `${t.gave} ${num(r.given_kes)}` : ''].filter(Boolean).join(', ')], [t.matumizi, -r.expenses, '']] as const).map(([k, v, sub]) => <div key={k} className="flex min-h-[52px] items-center justify-between gap-3 py-1.5"><dt className="min-w-0 text-s16">{k}{sub && <span className="block text-s14 text-dim">{sub}</span>}</dt><dd className="narrow text-s20 font-bold">{v < 0 ? `−${kes(-v)}` : kes(v)}</dd></div>)}
          </dl>
          <dl className="mt-3 grid grid-cols-3 gap-2">{[[t.cash, r.cash], [t.mpesa, r.mpesa], [t.credit, r.credit]].map(([k, v]) => <div key={k as string}><dt className="text-s14 text-dim">{k}</dt><dd className="narrow text-s20 font-bold">{num(v as number)}</dd></div>)}</dl>

          {r.days > 1 && <div className="mt-6"><DayBars label={t.sales_by_day} rows={r.by_day.map((x) => ({ key: x.day, name: date(x.day, r.days > 8 ? { day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric' }), value: x.revenue, note: t.n_sales(x.count) }))} /></div>}
          <div className="mt-6"><HourStrip label={t.busy_hours} hours={r.hours} /></div>

          {!!earns.length && <><H2>{t.earns}</H2><NameBars rows={earns.slice(0, 12).map((x) => ({ key: x.product_id, name: pick(lang, prod(x.product_id)), value: x.margin, show: x.known ? kes(x.margin) : t.cost_unknown, sub: `${kes(x.revenue)}${x.known && x.margin_pct !== null ? ` · ${t.margin_pct(x.margin_pct)}` : ''}` }))} /></>}
          {!!kinds.length && <><H2>{t.how_sold}</H2><NameBars rows={kinds.map(([k, v]) => ({ key: k, name: t[`kind_${k}`], value: v, show: kes(v) }))} /></>}
          {(!!spoils.length || r.markdown.saved > 0) && <><H2 right={<span className="narrow text-s20 font-bold text-rot">{kes(r.spoiled_kes)}</span>}>{t.upotevu}</H2><NameBars rows={spoils.slice(0, 8).map((x) => ({ key: x.product_id, name: pick(lang, prod(x.product_id)), value: x.spoiled_kes, show: kes(x.spoiled_kes), sub: t.spoiled_of(units(x.spoiled, prod(x.product_id)?.stock_unit ?? 'piece'), x.spoil_pct) }))} />{r.markdown.saved > 0 && <p className="mt-3 text-s16 text-leaf">{t.markdown_saved(kes(r.markdown.saved))}</p>}</>}
          {!!out.length && <><H2>{t.ran_out}</H2><List>{out.slice(0, 6).map((x) => <Row key={x.product_id} title={pick(lang, prod(x.product_id))} value={t.days_n(x.stockout_days)} />)}</List></>}
          {!!r.suppliers.length && <><H2>{t.wasambazaji}</H2><List>{r.suppliers.map((s) => <Row key={s.supplier_id} title={data.suppliers.find((x) => x.id === s.supplier_id)?.name} sub={t.spoil_pct(s.spoil_pct)} value={kes(s.bought_kes)} />)}</List></>}
          <H2>{t.also}</H2>
          <List>
            {r.best_day && r.days > 1 && <Row title={t.best_day} sub={date(r.best_day.day, { weekday: 'long', day: 'numeric', month: 'short' })} value={kes(r.best_day.revenue)} />}
            {r.orders.count > 0 && <Row title={t.oda} sub={[t.n_orders(r.orders.count), r.orders.on_time_pct !== null ? t.on_time(r.orders.on_time_pct) : '', r.orders.unpaid ? t.n_unpaid(r.orders.unpaid) : ''].filter(Boolean).join(' · ')} value={kes(r.orders.total)} />}
            <Row title={t.owed_to_you} sub={t.n_owe(debt.length)} value={kes(sum(debt, (x) => x.balance))} />
            <Row title={t.you_owe_short} sub={t.wasambazaji} value={kes(sum(owed, (x) => x))} />
            {r.variance.map((v) => <Row key={v.staff_id ?? 'x'} title={t.cash_gap_of(data.staff.find((s) => s.id === v.staff_id)?.name ?? '')} sub={t.closes_short(v.closes, v.short)} value={v.total < 0 ? `−${kes(-v.total)}` : kes(v.total)} tone={v.total < -b.settings.cash_tolerance_kes ? 'rot' : undefined} />)}
          </List>
          {r.days > 1 && (
            <details className="mt-6"><summary className="min-h-[48px] cursor-pointer py-3 text-s16 font-bold text-accent">{t.every_day}</summary>
              <div className="overflow-x-auto"><table className="num w-full text-right text-s14"><thead className="text-dim"><tr>{[t.day, t.sales, t.cash, t.mpesa, t.credit].map((h, i) => <th key={h} className={cx('px-1 py-2 font-semibold', i === 0 && 'text-left')}>{h}</th>)}</tr></thead><tbody>{r.by_day.map((x) => <tr key={x.day} className="border-t border-line"><td className="px-1 py-2 text-left">{date(x.day)}</td><td className="px-1 font-bold">{num(x.revenue)}</td><td className="px-1">{num(x.cash)}</td><td className="px-1">{num(x.mpesa)}</td><td className="px-1">{num(x.credit)}</td></tr>)}</tbody></table></div>
            </details>
          )}
          <Card className="no-print mt-6 grid grid-cols-2 gap-2 !p-3"><Btn tone="plain" onClick={() => void saveFile(`${b.slug}-${span.from}-${span.to}.csv`, reportCsv(r))}><Download size={18} />CSV</Btn><Btn tone="plain" onClick={() => window.print()}><Printer size={18} />{t.statement_short}</Btn></Card>
        </>
      )}
    </Page>
  );
}
