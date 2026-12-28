// The owner's desk: suppliers (item 9), expenses (item 10), licences (item 13) and alerts.
import { useMemo, useState } from 'react';
import { Banknote, Building2, Bus, Camera, Droplets, HardHat, IdCard, Package, Phone, Plus, Scale, ShieldCheck, Slice, Snowflake, Trash2, Wallet, type LucideIcon } from 'lucide-react';
import {
  COMPLIANCE_NAMES, creditors, DEFAULT_INTERVALS, deleteExpense, dueList, hhmm, kes, markCompliance, markRead, paySupplier, periodDays, recordExpense, report, saveCompliance, saveSupplier, sum, supplierBalances, ymd,
  addDays, type ComplianceItem, type ComplianceKind, type ExpenseCategory, type PayMethod, type Supplier, type SupplierKind, type Table,
} from '@fruit/shared';
import { useApp, useDay, useUser } from '@/lib/store';
import { dayText, pick, useT } from '@/i18n';
import { pickPhoto } from '@/lib/photo';
import { MpesaIcon } from '@/components/ServiceIcons';
import { AlertRow, useAlerts } from './Leo';
import { Btn, Chips, Empty, Field, Figure, H2, Keypad, Lamp, List, Page, Pill, Row, Segmented, Sheet, Switch, cx, inputCls, numOf } from '@/components/ui';

const KINDS: SupplierKind[] = ['wholesaler', 'broker', 'farmer', 'transporter', 'other'];
export function Wasambazaji() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const day = useDay();
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Supplier> | null>(null);
  const [pay, setPay] = useState<Supplier | null>(null);
  const owed = useMemo(() => creditors(data.suppliers, data.supplier_ledger, day), [data, day]);
  const bal = supplierBalances(data.supplier_ledger);
  const r = useMemo(() => report(data, addDays(day, -60), day), [data, day]);
  const s = data.suppliers.find((x) => x.id === open);
  const row = r.suppliers.find((x) => x.supplier_id === open);
  const rows = [...data.suppliers].sort((a, b) => (bal.get(b.id) ?? 0) - (bal.get(a.id) ?? 0));
  return (
    <Page title={t.wasambazaji} back right={<Btn tone="plain" onClick={() => setEdit({ name: '' })}><Plus size={18} />{t.add}</Btn>}>
      <Lamp value={sum(owed, (x) => x.balance)} className="mb-2" />
      <p className="mb-4 text-s16 text-dim">{t.you_owe_suppliers(owed.length)}</p>
      {!rows.length ? <Empty text={t.no_suppliers} action={<Btn onClick={() => setEdit({ name: '' })}>{t.add_supplier}</Btn>} /> : (
        <List>{rows.map((x) => { const q = r.suppliers.find((y) => y.supplier_id === x.id); const o = owed.find((y) => y.party.id === x.id); return <Row key={x.id} title={x.name} sub={[t[`sk_${x.kind}`], x.market, q && q.received ? t.spoil_pct(Math.round(q.spoil_pct)) : ''].filter(Boolean).join(' · ')} value={(bal.get(x.id) ?? 0) > 0 ? kes(bal.get(x.id) ?? 0) : undefined} valueSub={o ? t.since_days(o.oldest_days) : undefined} tone="rot" onClick={() => setOpen(x.id)} />; })}</List>
      )}
      {s && !pay && !edit && (
        <Sheet open onClose={() => setOpen(null)} title={s.name} footer={<div className="grid grid-cols-2 gap-2"><Btn tone="plain" onClick={() => setEdit(s)}>{t.edit}</Btn><Btn disabled={(bal.get(s.id) ?? 0) <= 0} onClick={() => setPay(s)}>{t.pay}</Btn></div>}>
          <div className="flex items-end justify-between gap-3"><div><p className="text-s14 text-dim">{t.you_owe_short}</p><p className={cx('narrow text-s40 font-extrabold', (bal.get(s.id) ?? 0) > 0 && 'text-rot')}>{kes(bal.get(s.id) ?? 0)}</p></div>{s.phone && <a href={`tel:+${s.phone}`} aria-label={t.call(s.name)} className="press grid h-12 w-12 place-items-center rounded-full border border-rule bg-surface"><Phone size={20} /></a>}</div>
          {s.notes && <p className="text-s14 text-dim">{s.notes}</p>}
          {!!row?.prices.length && <><H2>{t.price_history}</H2><List className="!px-0 border-x-0 rounded-none bg-transparent">{row.prices.slice(-10).reverse().map((p, i) => { const q = data.products.find((x) => x.id === p.product_id); return <Row key={i} title={pick(lang, q)} sub={dayText(lang, ymd(p.at))} value={q?.stock_unit === 'gram' ? t.cost_kilo(kes(p.unit_milli)) : t.cost_each((p.unit_milli / 1000).toFixed(1))} />; })}</List></>}
          {row && <p className="mt-3 text-s16">{t.supplier_60(kes(row.bought_kes), Math.round(row.spoil_pct))}{row.estimate_pct !== null ? ` ${t.supplier_est(Math.round(row.estimate_pct))}` : ''}</p>}
          <H2>{t.history}</H2>
          <div className="divide-y divide-line border-y border-line">{data.supplier_ledger.filter((l) => l.supplier_id === s.id).slice(-30).reverse().map((l) => <Row key={l.id} title={l.type === 'purchase' ? t.nunua : l.type === 'payment' ? t.paid_by(l.method === 'mpesa' ? 'M-Pesa' : t.cash) : t.adjusted} sub={dayText(lang, ymd(l.created_at))} value={`${l.type === 'payment' ? '−' : ''}${kes(l.amount_kes)}`} tone={l.type === 'payment' ? 'leaf' : undefined} />)}</div>
        </Sheet>
      )}
      {edit && (
        <Sheet open onClose={() => setEdit(null)} title={edit.id ? t.edit : t.add_supplier} footer={<Btn big className="w-full" disabled={!edit.name?.trim()} onClick={() => { if (act((d, a) => saveSupplier(d, a, { ...edit, name: edit.name?.trim() }).data, t.saved)) setEdit(null); }}>{t.save}</Btn>}>
          <div className="grid gap-4">
            <Field label={t.name}><input className={inputCls} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label={t.phone}><input className={inputCls} inputMode="tel" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label={t.market}><input className={inputCls} value={edit.market ?? ''} onChange={(e) => setEdit({ ...edit, market: e.target.value })} /></Field>
            <Field label={t.kind} group><Chips label={t.kind} value={edit.kind ?? 'wholesaler'} onChange={(kind) => setEdit({ ...edit, kind })} options={KINDS.map((k) => ({ value: k, label: t[`sk_${k}`] }))} /></Field>
            <Field label={t.note}><input className={inputCls} value={edit.notes ?? ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>
          </div>
        </Sheet>
      )}
      {pay && <PaySupplier s={pay} owed={bal.get(pay.id) ?? 0} onClose={() => setPay(null)} />}
    </Page>
  );
}
function PaySupplier({ s, owed, onClose }: { s: Supplier; owed: number; onClose: () => void }) {
  const t = useT();
  const act = useApp((x) => x.act);
  const [v, setV] = useState('');
  const [m, setM] = useState<PayMethod>('cash');
  const [box, setBox] = useState(false);
  return (
    <Sheet open onClose={onClose} title={t.pay_title(s.name)} footer={<Btn big className="w-full" disabled={!numOf(v)} onClick={() => { if (act((d, a) => paySupplier(d, a, s.id, numOf(v), m, { from_box: box && m === 'cash' }), t.payment_ok, true)) onClose(); }}>{t.save}</Btn>}>
      <Segmented label={t.how_paid} value={m} onChange={setM} options={[{ value: 'cash', label: t.cash, icon: <Banknote size={18} /> }, { value: 'mpesa', label: t.mpesa, icon: <span className="grid h-6 place-items-center rounded bg-white px-0.5"><MpesaIcon className="h-5 w-5" /></span> }]} />
      {m === 'cash' && <Switch on={box} onChange={setBox} label={t.from_box} sub={t.from_box_hint} />}
      <button className="block w-full" onClick={() => setV(String(owed))}><Figure value={v} pre="KSh" hint={t.tap_all(kes(owed))} /></button>
      <Keypad value={v} onChange={setV} />
    </Sheet>
  );
}

const CATS: Array<[ExpenseCategory, LucideIcon]> = [['transport', Bus], ['market_fee', Banknote], ['stall_rent', Building2], ['bags_cups', Package], ['water', Droplets], ['ice', Snowflake], ['knives_boards', Slice], ['wages', HardHat], ['licence', IdCard], ['scale', Scale], ['phone', Phone], ['other', Wallet]];
export function Matumizi() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const day = useDay();
  const [cat, setCat] = useState<ExpenseCategory | null>(null);
  const [v, setV] = useState('');
  const [note, setNote] = useState('');
  const [from, setFrom] = useState<'cash_box' | 'mpesa' | 'owner'>('cash_box');
  const [open, setOpen] = useState<string | null>(null);
  const month = periodDays('month', day);
  const rows = data.expenses.filter((e) => !e.deleted_at && e.incurred_on >= month.from).slice().reverse();
  const by = CATS.map(([c]) => ({ c, n: sum(rows.filter((e) => e.category === c), (e) => e.amount_kes) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const e = data.expenses.find((x) => x.id === open);
  return (
    <Page title={t.matumizi} back>
      <div className="grid grid-cols-3 gap-2">{CATS.map(([c, I]) => <button key={c} onClick={() => setCat(c)} className="press flex min-h-[84px] flex-col items-center justify-center gap-1.5 nm-card !rounded-panel px-1 text-center text-s14 font-bold leading-tight"><span className="text-accent"><I size={24} /></span>{t[`ex_${c}`]}</button>)}</div>
      <H2 right={<span className="narrow text-s20 font-bold">{kes(sum(rows, (x) => x.amount_kes))}</span>}>{t.this_month}</H2>
      {!rows.length ? <p className="text-s16 text-dim">{t.no_expenses}</p> : (
        <>
          <div className="mb-3 grid gap-1.5">{by.slice(0, 5).map((x) => <div key={x.c} className="grid grid-cols-[96px_1fr_auto] items-center gap-2 text-s14"><span className="truncate text-dim">{t[`ex_${x.c}`]}</span><span className="h-2 rounded bg-orange" style={{ width: `${Math.max(3, (x.n / by[0]!.n) * 100)}%` }} /><span className="num font-bold">{kes(x.n)}</span></div>)}</div>
          <List>{rows.slice(0, 40).map((x) => <Row key={x.id} title={t[`ex_${x.category}`]} sub={[dayText(lang, x.incurred_on), x.description].filter(Boolean).join(' · ')} value={kes(x.amount_kes)} onClick={() => setOpen(x.id)} />)}</List>
        </>
      )}
      {cat && (
        <Sheet open onClose={() => { setCat(null); setV(''); }} title={t[`ex_${cat}`]} footer={<Btn big className="w-full" disabled={!numOf(v)} onClick={() => { if (act((d, a) => recordExpense(d, a, { category: cat, amount_kes: numOf(v), description: note, paid_from: from }), t.saved, true)) { setCat(null); setV(''); setNote(''); } }}>{t.save}</Btn>}>
          <Figure value={v} pre="KSh" /><Keypad value={v} onChange={setV} />
          <Segmented className="mt-4" label={t.paid_from} value={from} onChange={setFrom} options={[{ value: 'cash_box', label: t.pf_box }, { value: 'mpesa', label: t.mpesa }, { value: 'owner', label: t.pf_owner }]} />
          <Field label={t.note} className="mt-3"><input className={inputCls} value={note} onChange={(x) => setNote(x.target.value)} /></Field>
        </Sheet>
      )}
      {e && <Sheet open onClose={() => setOpen(null)} title={t[`ex_${e.category}`]} footer={<Btn tone="danger" className="w-full" onClick={() => { if (act((d, a) => deleteExpense(d, a, e.id), t.deleted, true)) setOpen(null); }}><Trash2 size={18} />{t.delete}</Btn>}><p className="narrow text-s40 font-extrabold">{kes(e.amount_kes)}</p><p className="text-s16 text-dim">{[dayText(lang, e.incurred_on), e.description, t[`pf_${e.paid_from === 'cash_box' ? 'box' : e.paid_from}`]].filter(Boolean).join(' · ')}</p></Sheet>}
    </Page>
  );
}

export function Leseni() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const day = useDay();
  const [open, setOpen] = useState<ComplianceItem | null>(null);
  const [on, setOn] = useState('');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ kind: ComplianceKind; due: string; days: string; who: string | null } | null>(null);
  const rows = useMemo(() => dueList(data.compliance_items, day), [data.compliance_items, day]);
  const nameOf = (i: Pick<ComplianceItem, 'kind' | 'subject_id'>) => `${COMPLIANCE_NAMES[i.kind][lang === 'sw' ? 1 : 0]}${i.subject_id ? `: ${data.staff.find((s) => s.id === i.subject_id)?.name ?? ''}` : ''}`;
  const show = (d: string) => dayText(lang, d, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <Page title={t.leseni} back sub={t.leseni_hint} right={<button aria-label={t.add} onClick={() => setAdding({ kind: 'business_permit', due: addDays(day, 30), days: '365', who: null })} className="press grid h-12 w-12 place-items-center rounded-full border border-rule bg-surface"><Plus size={20} /></button>}>
      <List>{rows.map(({ item, days_left, state }) => <Row key={item.id} icon={<ShieldCheck size={24} className={cx('shrink-0', state === 'overdue' ? 'text-rot' : state === 'ok' ? 'text-leaf' : 'text-ripe')} />} title={nameOf(item)} sub={item.last_done_on ? t.last_done(show(item.last_done_on)) : t.set_date} valueSub={<Pill tone={state === 'overdue' ? 'rot' : state === 'ok' ? 'leaf' : 'ripe'}>{days_left < 0 ? t.overdue_n(-days_left) : days_left > 60 ? show(item.next_due_on) : t.due_in(days_left)}</Pill>} onClick={() => { setOpen(item); setOn(day); setNote(''); setProof(null); }} />)}</List>
      {open && (
        <Sheet open onClose={() => setOpen(null)} title={nameOf(open)} footer={<Btn big className="w-full" onClick={() => { if (act((d, a) => markCompliance(d, a, open.id, on, note, proof), t.licence_done, true)) setOpen(null); }}>{t.mark_done}</Btn>}>
          <div className="grid gap-4">
            <Field label={t.done_on} hint={t.next_due_calc(show(addDays(on || day, open.interval_days)))}><input type="date" className={inputCls} max={day} value={on} onChange={(e) => setOn(e.target.value || day)} /></Field>
            <Field label={t.note}><input className={inputCls} placeholder={t.licence_no} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <label className={cx('press flex min-h-[48px] cursor-pointer items-center gap-2 text-s16 font-semibold', proof ? 'text-leaf' : 'text-accent')}><Camera size={20} />{proof ? t.photo_added : t.photo_proof}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickPhoto(f, 1000, true).then(setProof).catch(() => toast(t.photo_bad, 'err')); }} /></label>
            {proof && <img src={proof} alt="" className="max-h-48 rounded-xl object-contain" />}
            {data.compliance_events.filter((e) => e.item_id === open.id).slice(-5).reverse().map((e) => <div key={e.id} className="flex items-center gap-3 border-t border-line pt-3"><span className="flex-1 text-s16">{show(e.done_on)}{e.note ? `, ${e.note}` : ''}</span>{e.proof_path && <img src={e.proof_path} alt={t.photo_proof} className="h-14 w-14 rounded-lg object-cover" />}</div>)}
          </div>
        </Sheet>
      )}
      {adding && (
        <Sheet open onClose={() => setAdding(null)} title={t.add_licence} footer={<Btn big className="w-full" onClick={() => { if (act((d, a) => saveCompliance(d, a, { kind: adding.kind, interval_days: Math.max(1, numOf(adding.days)), next_due_on: adding.due, subject_id: adding.who }).data, t.saved)) setAdding(null); }}>{t.save}</Btn>}>
          <div className="grid gap-4">
            <Field label={t.kind} group><Chips label={t.kind} value={adding.kind} onChange={(kind) => setAdding({ ...adding, kind, days: String(DEFAULT_INTERVALS[kind]) })} options={(Object.keys(COMPLIANCE_NAMES) as ComplianceKind[]).map((k) => ({ value: k, label: COMPLIANCE_NAMES[k][lang === 'sw' ? 1 : 0] }))} /></Field>
            {adding.kind === 'food_certificate' && <Field label={t.whose} group><Chips label={t.whose} value={adding.who} onChange={(who) => setAdding({ ...adding, who })} options={data.staff.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))} /></Field>}
            <div className="grid grid-cols-2 gap-3"><Field label={t.next_due}><input type="date" className={inputCls} value={adding.due} onChange={(e) => setAdding({ ...adding, due: e.target.value || day })} /></Field><Field label={t.every_days}><input className={cx(inputCls, 'num')} inputMode="numeric" value={adding.days} onChange={(e) => setAdding({ ...adding, days: e.target.value })} /></Field></div>
          </div>
        </Sheet>
      )}
    </Page>
  );
}

/** Every alert that holds now, and what was sent before. */
/** What a refused change was about, in the words of its own screen. */
const WHAT: Partial<Record<Table, (t: ReturnType<typeof useT>) => string>> = {
  sales: (t) => t.sales, sale_lines: (t) => t.sales, stock_moves: (t) => t.tab_stoo, batches: (t) => t.tab_stoo, stock_counts: (t) => t.count, purchases: (t) => t.nunua, purchase_lines: (t) => t.nunua, credit_ledger: (t) => t.tab_madeni,
  customers: (t) => t.wateja, orders: (t) => t.oda, order_events: (t) => t.oda, cash_sessions: (t) => t.funga, expenses: (t) => t.matumizi, mpesa_txns: (t) => t.mpesa, staff: (t) => t.wafanyakazi, products: (t) => t.prices, price_items: (t) => t.prices,
};
export function Arifa() {
  const t = useT();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const user = useUser();
  const list = useAlerts().filter((a) => a.go !== 'arifa');
  const refused = useApp((s) => s.refused);
  const lang = useApp((s) => s.lang);
  const old = data.notifications.slice(-40).reverse();
  return (
    <Page title={t.arifa} back right={old.some((n) => !n.read_at) ? <Btn tone="quiet" onClick={() => act((d, a) => markRead(d, a))}>{t.mark_read}</Btn> : undefined}>
      {!!refused.length && (
        <section className="mb-6">
          <H2 className="!mt-0">{t.refused_title}</H2>
          <List>{refused.map((r) => { const p = r.op.payload as { amount_kes?: number; name?: string; code?: string }; return <Row key={r.op_id} title={[WHAT[r.op.entity]?.(t) ?? t.a_change, p.name ?? p.code, p.amount_kes ? kes(p.amount_kes) : ''].filter(Boolean).join(' · ')} sub={[r.reason, data.staff.find((s) => s.id === r.op.by)?.name, `${dayText(lang, ymd(r.op.client_ts))} ${hhmm(r.op.client_ts)}`].filter(Boolean).join(' · ')} />; })}</List>
          <div className="mt-3 grid grid-cols-2 gap-2"><Btn onClick={() => void import('@/lib/sync').then((m) => m.sendAgain())}>{t.send_again}</Btn><Btn tone="plain" onClick={() => void import('@/lib/sync').then((m) => m.clearRefused())}>{t.leave_out}</Btn></div>
        </section>
      )}
      {!list.length && !old.length && !refused.length && <Empty text={t.no_alerts} />}
      {!!list.length && <List>{list.map((a) => <AlertRow key={a.key} a={a} />)}</List>}
      {!!old.length && user?.role === 'owner' && <><H2>{t.earlier}</H2><List>{old.map((n) => <Row key={n.id} title={<span className={n.read_at ? 'font-medium' : ''}>{n.title}</span>} sub={`${dayText(lang, ymd(n.created_at))} ${hhmm(n.created_at)}${n.body ? `. ${n.body}` : ''}`} />)}</List></>}
    </Page>
  );
}
