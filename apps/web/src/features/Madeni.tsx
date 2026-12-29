// Debts (section 8 item 8): who owes what, oldest first in colour. Swipe a row right to take a payment, left to write a
// reminder; tap it for the whole story.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Banknote, HandCoins, MessageCircle, Phone, Plus } from 'lucide-react';
import { addDebt, balances, creditCheck, debtors, draftMessage, kes, lineText, recordPayment, reminderText, sum, telLink, waLink, type AgeBucket, type CreditRow, type Customer, type Debtor, type PayMethod } from '@fruit/shared';
import { Avatar } from '@/components/Chrome';
import { useApp, useCan, useDay } from '@/lib/store';
import { momentText, useBiz, useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { MpesaIcon, WhatsAppIcon } from '@/components/ServiceIcons';
import { CustomerPicker } from '@/components/CustomerPicker';
import { Lamp, Btn, Empty, Field, Figure, Keypad, Page, Row, Segmented, Sheet, cx, inputCls, numOf } from '@/components/ui';

export function Madeni() {
  const t = useT();
  const data = useApp((s) => s.data);
  const intent = useApp((s) => s.intent);
  const day = useDay();
  const can = useCan();
  const [tab, setTab] = useState<'all' | AgeBucket>('all');
  const [open, setOpen] = useState<string | null>(intent && data.customers.some((c) => c.id === intent) ? intent : null);
  const [pay, setPay] = useState<string | null>(null);
  const [remind, setRemind] = useState<Debtor | null>(null);
  const [adding, setAdding] = useState(intent === 'new');
  const list = useMemo(() => debtors(data.customers, data.credit_ledger, day), [data.customers, data.credit_ledger, day]);
  const by = (b: AgeBucket) => list.filter((d) => d.bucket === b);
  const total = sum(list, (d) => d.balance);
  const shown = tab === 'all' ? list : by(tab);
  return (
    <Page title={t.tab_madeni} right={can('debt_record') ? <Btn tone="plain" onClick={() => setAdding(true)}><Plus size={18} />{t.debt}</Btn> : undefined}>
      <Lamp value={total} testId="debt-total" foot={t.n_owe(list.length)} className="mb-4" />
      {!!list.length && <Segmented label={t.age} value={tab} onChange={setTab} options={[{ value: 'all', label: t.all }, { value: '0-7', label: t.age_week }, { value: '8-30', label: t.age_month }, { value: '30+', label: t.age_old }]} className="mb-3" />}
      {!list.length ? <Empty text={t.no_debts} /> : !shown.length ? <p className="py-4 text-s16 text-dim">{t.none_here}</p> : (
        <div className="divide-y divide-line overflow-hidden nm-card">
          {shown.map((d) => <DebtRow key={d.party.id} d={d} onOpen={() => setOpen(d.party.id)} onPay={() => setPay(d.party.id)} onRemind={can('reminders') ? () => setRemind(d) : undefined} />)}
        </div>
      )}
      {!!list.length && <p className="mt-2 text-s14 text-dim">{can('reminders') ? t.swipe_hint : t.swipe_hint_pay}</p>}
      <CustomerSheet id={open} onClose={() => setOpen(null)} onPay={(id) => { setOpen(null); setPay(id); }} onRemind={(d) => { setOpen(null); setRemind(d); }} />
      <PaymentSheet id={pay} onClose={() => setPay(null)} />
      <ReminderSheet d={remind} onClose={() => setRemind(null)} />
      <DebtSheet open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}

function DebtRow({ d, onOpen, onPay, onRemind }: { d: Debtor; onOpen: () => void; onPay: () => void; onRemind?: () => void }) {
  const t = useT();
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dx, setDx] = useState(0);
  const moved = useRef(false);
  const end = () => { if (dx > 80) onPay(); else if (dx < -80 && onRemind) onRemind(); start.current = null; setDx(0); };
  return (
    <div className="relative" data-noswipe style={{ touchAction: 'pan-y' }}
      onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; moved.current = false; }}
      onPointerMove={(e) => { if (!start.current) return; const x = e.clientX - start.current.x; if (Math.abs(x) > 12 && Math.abs(x) > Math.abs(e.clientY - start.current.y)) { moved.current = true; setDx(Math.max(-120, Math.min(120, !onRemind && x < 0 ? 0 : x))); } }}
      onPointerUp={end} onPointerCancel={() => { start.current = null; setDx(0); }} onPointerLeave={() => start.current && end()}>
      {dx !== 0 && <div className={cx('absolute inset-0 flex items-center px-4 text-s16 font-bold text-black', dx > 0 ? 'justify-start bg-[var(--success)]' : 'justify-end bg-orange')}>{dx > 0 ? t.pay : t.remind}</div>}
      <button onClick={() => !moved.current && onOpen()} className="relative flex min-h-[68px] w-full select-none items-center gap-3 bg-surface px-4 text-left" style={{ transform: dx ? `translateX(${dx}px)` : undefined }}>
        <Avatar name={d.party.name} size={40} tone={d.bucket === '0-7' ? 'success' : d.bucket === '8-30' ? 'warning' : 'danger'} />
        <span className="min-w-0 flex-1"><span className="block truncate text-s16 font-semibold">{d.party.name}</span><span className="block text-s14 text-dim">{t.since_days(d.oldest_days)}</span></span>
        <span className={cx('narrow text-s20 font-bold', d.bucket === '30+' && 'text-rot')}>{kes(d.balance)}</span>
      </button>
    </div>
  );
}

export function CustomerSheet({ id, onClose, onPay, onRemind, onEdit, top }: { id: string | null; onClose: () => void; onPay: (id: string) => void; onRemind?: (d: Debtor) => void; onEdit?: (c: Customer) => void; top?: ReactNode }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const day = useDay();
  const can = useCan();
  const c = data.customers.find((x) => x.id === id);
  if (!c) return null;
  const rows = data.credit_ledger.filter((l) => l.customer_id === c.id).slice().reverse().slice(0, 40);
  const bal = balances(data.credit_ledger).get(c.id) ?? 0;
  const d = debtors([c], data.credit_ledger, day)[0];
  /** What the debt was for: the order, the note, or the fruit that was taken. */
  const what = (l: CreditRow) => (l.order_id ? data.orders.find((o) => o.id === l.order_id)?.code ?? t.order : l.note || data.sale_lines.filter((x) => l.sale_id && x.sale_id === l.sale_id).map((x) => lineText(data, x, lang)).join(', ') || t.on_credit);
  return (
    <Sheet open onClose={onClose} title={c.name} footer={<div className="grid grid-cols-2 gap-2">{d && onRemind && can('reminders') ? <Btn tone="plain" onClick={() => onRemind(d)}><WhatsAppIcon className="h-5 w-5" />{t.remind}</Btn> : onEdit ? <Btn tone="plain" onClick={() => onEdit(c)}>{t.edit}</Btn> : <span />}<Btn tone="leaf" disabled={bal <= 0} onClick={() => onPay(c.id)}>{t.pay}</Btn></div>}>
      {top}
      <div className="flex items-end justify-between gap-3"><div><p className="text-s14 text-dim">{t.balance}</p><p className={cx('narrow text-s40 font-extrabold', bal > 0 ? 'text-rot' : 'text-leaf')}>{kes(bal)}</p></div>
        {c.phone && <a href={telLink(c.phone)} className="press grid h-12 w-12 place-items-center rounded-full border border-rule bg-surface" aria-label={t.call(c.name)}><Phone size={20} /></a>}</div>
      {(c.location_text || c.landmark) && <p className="mt-1 text-s14 text-dim">{[c.location_text, c.landmark].filter(Boolean).join(', ')}</p>}
      <div className="mt-3 divide-y divide-line border-y border-line">
        {rows.map((l) => <Row key={l.id} title={l.type === 'charge' ? what(l) : l.type === 'payment' ? t.paid_by(l.method === 'mpesa' ? 'M-Pesa' : t.cash) : t.adjusted} sub={`${momentText(lang, l.created_at)}`} value={`${l.type === 'payment' ? '−' : ''}${kes(l.amount_kes)}`} tone={l.type === 'payment' ? 'leaf' : undefined} />)}
        {!rows.length && <p className="py-4 text-s16 text-dim">{t.no_history}</p>}
      </div>
    </Sheet>
  );
}
export function PaymentSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useT();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const [v, setV] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [busy, setBusy] = useState(false);
  const c = data.customers.find((x) => x.id === id);
  if (!c) return null;
  const bal = balances(data.credit_ledger).get(c.id) ?? 0;
  const close = () => { setV(''); onClose(); };
  const prompt = async () => {
    setBusy(true);
    const r = await (await import('@/lib/cloud')).requestStk({ phone: c.phone, amount_kes: numOf(v), purpose: 'debt', ref_id: c.id });
    setBusy(false);
    toast(r.error ?? t.stk_sent(c.name), r.error ? 'err' : 'ok');
    if (!r.error) close();
  };
  return (
    <Sheet open onClose={close} title={t.pay_title(c.name)} footer={
      <div className={cx('grid gap-2', LIVE && method === 'mpesa' && c.phone && 'grid-cols-2')}>
        {LIVE && method === 'mpesa' && c.phone && <Btn tone="plain" disabled={!numOf(v) || busy} onClick={() => void prompt()}>{t.stk_ask}</Btn>}
        <Btn tone="leaf" big disabled={!numOf(v)} onClick={() => { if (act((d, a) => recordPayment(d, a, c.id, numOf(v), method), numOf(v) >= bal ? t.debt_cleared(c.name) : t.payment_ok, true)) close(); }}>{t.save}</Btn>
      </div>}>
      <Segmented label={t.how_paid} value={method} onChange={setMethod} options={[{ value: 'cash', label: t.cash, icon: <Banknote size={18} /> }, { value: 'mpesa', label: t.mpesa, icon: <span className="grid h-6 place-items-center rounded bg-white px-0.5"><MpesaIcon className="h-5 w-5" /></span> }]} />
      <button onClick={() => setV(String(bal))} className="mt-4 block w-full"><Figure value={v} pre="KSh" hint={t.tap_all(kes(bal))} /></button>
      <Keypad value={v} onChange={setV} />
    </Sheet>
  );
}
export function ReminderSheet({ d, onClose }: { d: Debtor | null; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const b = useBiz();
  const act = useApp((s) => s.act);
  const [text, setText] = useState<string | null>(null);
  if (!d) return null;
  const c = d.party as Customer;
  const body = text ?? reminderText(d, b, lang);
  const close = () => { setText(null); onClose(); };
  const save = (sent: boolean) => act((x, a) => draftMessage(x, a, { to_phone: c.phone, body, purpose: 'reminder', customer_id: c.id, sent }), sent ? undefined : t.draft_saved);
  return (
    <Sheet open onClose={close} title={t.remind_title(c.name)} footer={
      <div className="grid grid-cols-2 gap-2"><Btn tone="plain" onClick={() => { if (save(false)) close(); }}>{t.save_for_later}</Btn>
        {c.phone ? <a href={waLink(c.phone, body)} target="_blank" rel="noreferrer" onClick={() => { if (save(true)) close(); }} className="nm-btn nm-btn-touch nm-btn-primary"><WhatsAppIcon className="h-5 w-5" />{t.send}</a> : <Btn disabled>{t.no_phone}</Btn>}</div>}>
      <Field label={t.message}><textarea className={cx(inputCls, 'min-h-[160px] py-3 leading-relaxed')} value={body} onChange={(e) => setText(e.target.value)} /></Field>
      {c.phone && <a href={`${telLink(c.phone).replace('tel', 'sms')}?body=${encodeURIComponent(body)}`} onClick={() => save(true)} className="mt-2 inline-flex min-h-[48px] items-center gap-2 text-s16 font-semibold text-accent"><MessageCircle size={18} />{t.by_sms}</a>}
    </Sheet>
  );
}
function DebtSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const act = useApp((s) => s.act);
  const [c, setC] = useState<string | null>(null);
  const [v, setV] = useState('');
  const [note, setNote] = useState('');
  const [over, setOver] = useState<string | null>(null);
  const data = useApp((s) => s.data);
  if (!open) return null;
  const close = () => { setC(null); setV(''); setNote(''); setOver(null); onClose(); };
  // Over the customer's limit is a warning to answer, not a wall (7.8).
  const save = () => {
    const who = data.customers.find((x) => x.id === c);
    const r = who && creditCheck(balances(data.credit_ledger).get(who.id) ?? 0, numOf(v), who.credit_limit_kes);
    if (who && r && !r.ok && !over) { setOver(t.over_limit(who.name, kes(r.over))); return; }
    if (act((d, a) => addDebt(d, a, c!, numOf(v), note, !!over), t.saved, true)) close();
  };
  return (
    <Sheet open onClose={close} title={t.add_debt} footer={<>{over && <p className="mb-2 text-s16 font-bold text-ripe" role="alert">{over}</p>}<Btn big className="w-full" disabled={!c || !numOf(v)} onClick={save}><HandCoins size={20} />{over ? t.write_anyway : t.save}</Btn></>}>
      <div className="grid gap-4">
        <Field label={t.customer} group><CustomerPicker value={c} onPick={(x) => { setC(x); setOver(null); }} /></Field>
        {c && <><Field label={t.amount}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={v} onChange={(e) => { setV(e.target.value); setOver(null); }} /></Field><Field label={t.what_for}><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field></>}
      </div>
    </Sheet>
  );
}
