// Customers: who comes most, what they take, and when to thank them. A visit is a day on which someone bought (loyalty.ts);
// the Fruit Agent watches the counts and says when a gift is due. Everyone else is one search away.
import { useEffect, useMemo, useState } from 'react';
import { Contact, Gift, Pencil, Plus, Search, Star } from 'lucide-react';
import { balances, customerFacts, dayWords, draftMessage, findByName, firstName, giftName, giveReward, itemName, kes, normalizePhone, num, rewardRule, saveBusiness, saveCustomer, waLink, type Customer, type CustomerFacts, type CustomerKind } from '@fruit/shared';
import { useApp, useCan, useDay } from '@/lib/store';
import { useBiz, useT } from '@/i18n';
import { Avatar } from '@/components/Chrome';
import { WhatsAppIcon } from '@/components/ServiceIcons';
import { CustomerSheet, PaymentSheet } from './Madeni';
import { Btn, Chips, Empty, Field, List, Page, Pill, Row, Segmented, Sheet, Stepper, Switch, cx, inputCls, numOf } from '@/components/ui';

const KINDS: CustomerKind[] = ['regular', 'office', 'hotel', 'school', 'event', 'reseller', 'walk_in'];
type Picked = Array<{ name?: string[]; tel?: string[] }>;
/** A face inside a ring that fills with each visit; full means a gift is due. */
function Ring({ f, size = 76 }: { f: CustomerFacts; size?: number }) {
  const every = f.since_gift + f.to_go || 1;
  const part = Math.min(1, f.since_gift / every);
  const r = size / 2 - 4;
  const len = 2 * Math.PI * r;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg className="absolute inset-0 -rotate-90" width={size} height={size} aria-hidden><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-strong)" strokeWidth={5} /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={f.ready ? 'var(--leaf)' : 'var(--orange)'} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${len * part} ${len}`} style={{ transition: 'stroke-dasharray 700ms var(--ease)' }} /></svg>
      <Avatar name={f.customer.name} size={size - 18} tone={f.ready ? 'success' : 'brand'} />
      {f.customer.favourite && <span className="absolute -right-0.5 top-0 grid h-6 w-6 place-items-center rounded-full bg-orange text-black"><Star size={13} fill="currentColor" /></span>}
    </span>
  );
}

export function Wateja() {
  const t = useT();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const lang = useApp((s) => s.lang);
  const can = useCan();
  const day = useDay();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'all' | 'fav' | 'quiet' | 'owe'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Customer> | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [rule, setRule] = useState(false);
  const facts = useMemo(() => customerFacts(data, day), [data.sales, data.sale_lines, data.customers, data.rewards, data.mpesa_txns, data.businesses, day]);
  const bal = useMemo(() => balances(data.credit_ledger), [data.credit_ledger]);
  const r = rewardRule(data);
  useEffect(() => { if (intent && data.customers.some((c) => c.id === intent)) { setOpen(intent); clearIntent(); } }, [intent]);
  const best = facts.filter((f) => f.visits_30 > 0).sort((a, b) => Number(b.ready) - Number(a.ready) || b.visits_30 - a.visits_30).slice(0, 8);
  const found = q.trim() ? new Set(findByName(data.customers, q, (c) => [c.name, c.nickname]).map((c) => c.id)) : null;
  const shown = facts.filter((f) => (found ? found.has(f.customer.id) : tab === 'all' || (tab === 'fav' ? f.level === 'favourite' || f.level === 'star' : tab === 'quiet' ? f.missing : (bal.get(f.customer.id) ?? 0) > 0))).slice(0, 200);
  const contacts = (navigator as unknown as { contacts?: { select: (p: string[], o: object) => Promise<Picked> } }).contacts;
  const addMany = (people: Array<{ name: string; phone: string }>) => {
    const known = new Set(data.customers.map((c) => c.phone).filter(Boolean));
    const fresh = people.filter((p) => p.name.trim() && !(p.phone && known.has(normalizePhone(p.phone) ?? '-')));
    if (!fresh.length) { toast(t.none_new, 'warn'); return; }
    act((d, a) => fresh.reduce((x, p) => saveCustomer(x, a, { name: p.name.trim().slice(0, 60), phone: normalizePhone(p.phone) ?? '' }).data, d), t.added_n(fresh.length));
  };
  const give = (f: CustomerFacts) => act((d, a) => { const item = d.price_items.find((i) => i.active && ['cup', 'juice'].includes(i.kind) && r.gift.toLowerCase().includes(i.label.toLowerCase().replace(' salad', ''))) ?? d.price_items.find((i) => i.active && i.kind === 'cup' && /cup/i.test(r.gift)); return giveReward(d, a, { customer_id: f.customer.id, gift: r.gift, visits: f.since_gift, price_item_id: item?.id }); }, t.gift_given(firstName(f.customer.name)), true);
  const one = facts.find((f) => f.customer.id === open);
  return (
    <Page title={t.wateja} back right={<Btn onClick={() => setEdit({ name: '' })}><Plus size={18} />{t.add}</Btn>}>
      {!!best.length && !q && (
        <section className="deep nm-kpi nm-kpi-lamp !gap-0 overflow-hidden !p-0 shadow-2" aria-label={t.best_customers}>
          <div className="flex items-baseline justify-between gap-3 px-5 pt-5"><h2 className="wide text-s20 font-bold">{t.best_customers}</h2><span className="text-s14 text-dim">{t.thirty_days}</span></div>
          <div className="no-bar flex snap-x gap-3 overflow-x-auto px-5 pb-5 pt-4" data-noswipe>
            {best.map((f) => (
              <article key={f.customer.id} className="flex w-[148px] shrink-0 snap-start scroll-ml-5 flex-col items-center rounded-panel border border-line bg-[var(--surface-2)] px-3 pb-3 pt-4 text-center">
                <button onClick={() => setOpen(f.customer.id)} className="press grid w-full justify-items-center gap-2"><Ring f={f} /><span className="block w-full truncate text-s16 font-bold">{f.customer.name}</span><span className="block text-s14 text-dim">{t.visits_n(f.visits_30)}</span></button>
                {r.on && (f.ready ? <button onClick={() => give(f)} className="press mt-3 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full bg-[var(--success)] text-[15px] font-bold text-black"><Gift size={17} />{t.gift_give}</button> : <p className="mt-3 grid min-h-[44px] place-items-center text-s14 text-dim">{t.gift_to_go(f.to_go)}</p>)}
              </article>
            ))}
          </div>
        </section>
      )}
      {can('settings') && !q && <button onClick={() => setRule(true)} className="nm-card mt-3 flex min-h-[64px] w-full items-center gap-3 px-4 text-left"><span className="nm-disc h-11 w-11"><Gift size={20} /></span><span className="min-w-0 flex-1"><span className="block break-words text-s16 font-semibold">{r.on ? t.gift_rule(r.every, giftName(r.gift, lang)) : t.gift_off}</span><span className="block text-s14 text-dim">{t.gift_rule_sub}</span></span><Pencil size={18} className="shrink-0 text-dim" /></button>}
      <label className="relative mb-3 mt-5 block"><span className="sr-only">{t.find_customer}</span><Search size={20} className="absolute left-3 top-3.5 text-dim" /><input type="search" className={cx(inputCls, 'pl-10')} placeholder={t.find_customer} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {!!data.customers.length && !q && <Segmented className="mb-3" label={t.wateja} value={tab} onChange={setTab} options={[{ value: 'all', label: t.all }, { value: 'fav', label: t.cu_fav }, { value: 'quiet', label: t.cu_quiet }, { value: 'owe', label: t.cu_owe }]} />}
      {!data.customers.length ? <Empty text={t.no_customers} action={<Btn onClick={() => setEdit({ name: '' })}>{t.first_customer}</Btn>} /> : !shown.length ? <p className="py-4 text-s16 text-dim">{tab === 'quiet' && !q ? t.nobody_quiet : t.none_here}</p> : (
        <List>{shown.map((f) => { const owes = bal.get(f.customer.id) ?? 0; return (
          <Row key={f.customer.id} icon={<Avatar name={f.customer.name} size={44} tone={f.level === 'star' || f.level === 'favourite' ? 'brand' : 'neutral'} />} onClick={() => setOpen(f.customer.id)}
            title={<span className="inline-flex max-w-full items-center gap-1.5">{f.customer.name}{(f.customer.favourite || f.level === 'star') && <Star size={15} className="shrink-0 text-accent" fill="currentColor" />}</span>}
            sub={f.last_on ? `${t.visits_n(f.visits_30)} · ${dayWords(f.last_on, day, lang === 'sw')}` : t[`ck_${f.customer.kind}`]} value={owes > 0 ? kes(owes) : undefined} tone="rot" valueSub={f.ready && r.on ? <Pill tone="leaf"><Gift size={13} />{t.gift}</Pill> : undefined} />); })}</List>
      )}
      <div className="mt-4 grid gap-1">
        {contacts && <Btn tone="quiet" onClick={() => void contacts.select(['name', 'tel'], { multiple: true }).then((x) => addMany(x.map((y) => ({ name: y.name?.[0] ?? '', phone: y.tel?.[0] ?? '' })))).catch(() => undefined)}><Contact size={18} />{t.from_contacts}</Btn>}
        <Btn tone="quiet" onClick={() => setPaste('')}>{t.paste_list}</Btn>
      </div>
      {!edit && <CustomerSheet id={open} onClose={() => setOpen(null)} onPay={(id) => { setOpen(null); setPay(id); }} onEdit={(c) => { setOpen(null); setEdit(c); }} top={one && <Story f={one} onGive={() => give(one)} />} />}
      <PaymentSheet id={pay} onClose={() => setPay(null)} />
      {edit && <EditSheet start={edit} onClose={() => setEdit(null)} />}
      {rule && <RuleSheet onClose={() => setRule(false)} />}
      {paste !== null && (
        <Sheet open onClose={() => setPaste(null)} title={t.paste_list} footer={<Btn big className="w-full" disabled={!paste.trim()} onClick={() => { addMany(paste.split('\n').map((l) => { const phone = /(\+?\d[\d\s-]{7,})/.exec(l)?.[1] ?? ''; return { phone, name: l.replace(phone, '').replace(/[,;\t]+/g, ' ').trim() }; })); setPaste(null); }}>{t.add}</Btn>}>
          <Field label={t.paste_hint}><textarea className={cx(inputCls, 'min-h-[200px] py-3')} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Mama Achieng 0712 345 678\nBaba Kevin 0722 000 111'} /></Field>
        </Sheet>
      )}
    </Page>
  );
}
/** The top of a customer's sheet: how often they come, the way to the next gift, what they take, and what the agent was told. */
function Story({ f, onGive }: { f: CustomerFacts; onGive: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const day = useDay();
  const b = useBiz();
  const can = useCan();
  const r = rewardRule(data);
  const c = f.customer;
  const usual = f.usual.map((u) => { const i = data.price_items.find((x) => x.id === u.price_item_id); return i ? itemName(data, i, lang) : u.label; });
  const notes = data.memories.filter((m) => !m.deleted_at && m.about_id === c.id);
  const hello = f.ready ? t.wa_gift(firstName(c.name), b.name, giftName(r.gift, lang)) : f.missing ? t.wa_missed(firstName(c.name), b.name) : t.wa_hello(firstName(c.name), b.name);
  return (
    <div className="mb-5 border-b border-line pb-5">
      <div className="flex items-center gap-4"><Ring f={f} size={84} />
        <div className="min-w-0 flex-1"><p className="text-s16 font-bold">{t[`lv_${f.level}`]}</p><p className="text-s14 text-dim">{f.last_on ? t.last_came(dayWords(f.last_on, day, lang === 'sw')) : t.never_came}</p>
          {r.on && f.visits > 0 && <p className={cx('mt-1 text-s14 font-semibold', f.ready ? 'text-leaf' : 'text-accent')}>{f.ready ? t.gift_ready(giftName(r.gift, lang)) : t.gift_to_go(f.to_go)}</p>}</div>
        <button aria-pressed={!!c.favourite} aria-label={t.favourite} onClick={() => act((d, a) => saveCustomer(d, a, { id: c.id, favourite: !c.favourite }).data)} className={cx('press grid h-12 w-12 shrink-0 place-items-center rounded-full border', c.favourite ? 'border-transparent bg-orange text-black' : 'border-edge text-dim')}><Star size={22} fill={c.favourite ? 'currentColor' : 'none'} /></button>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">{[[num(f.visits_30), t.visits], [num(f.spent_30), t.spent], [num(f.visits), t.visits_all]].map(([v, k]) => <div key={k} className="rounded-xl bg-sunk px-1 py-2.5"><dd className="narrow text-s20 font-extrabold">{v}</dd><dt className="text-s14 text-dim">{k}</dt></div>)}</dl>
      {!!usual.length && <p className="mt-3 text-s16"><span className="text-dim">{t.usually} </span>{usual.join(', ')}</p>}
      {!!notes.length && <ul className="mt-2 grid gap-1 text-s16">{notes.map((m) => <li key={m.id} className="border-l-2 border-orange pl-3">{m.text}</li>)}</ul>}
      <div className="mt-4 grid grid-cols-2 gap-2">
        {r.on && <Btn tone={f.ready ? 'leaf' : 'plain'} onClick={onGive}><Gift size={18} />{t.gift_give}</Btn>}
        {c.phone && can('reminders') && <a href={waLink(c.phone, hello)} target="_blank" rel="noreferrer" onClick={() => act((d, a) => draftMessage(d, a, { to_phone: c.phone, body: hello, purpose: 'broadcast', customer_id: c.id, sent: true }))} className="nm-btn nm-btn-touch nm-btn-outline"><WhatsAppIcon className="h-5 w-5" />{t.say_hello}</a>}
      </div>
    </div>
  );
}
function RuleSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const act = useApp((s) => s.act);
  const b = useBiz();
  const [r, setR] = useState(() => { const x = rewardRule(useApp.getState().data); return { ...x, gift: giftName(x.gift, lang) }; });
  const save = () => { if (act((d, a) => saveBusiness(d, a, { settings: { ...b.settings, rewards: { ...r, gift: r.gift.trim() === giftName('a free fruit cup', lang) ? 'a free fruit cup' : r.gift.trim() } } }), t.saved, true)) onClose(); };
  return (
    <Sheet open onClose={onClose} title={t.gifts} footer={<Btn big className="w-full" disabled={!r.gift.trim()} onClick={save}>{t.save}</Btn>}>
      <div className="grid gap-4">
        <Switch label={t.gifts_on} sub={t.gifts_on_sub} on={r.on} onChange={(on) => setR({ ...r, on })} />
        <Field label={t.gift_after} group><Stepper label={t.gift_after} min={2} max={100} value={r.every} onChange={(every) => setR({ ...r, every })} /></Field>
        <Field label={t.gift_what}><input className={inputCls} value={r.gift} onChange={(e) => setR({ ...r, gift: e.target.value })} /></Field>
        <Chips label={t.gift_what} value={null} onChange={(gift) => setR({ ...r, gift })} options={[t.gift_a, t.gift_b, t.gift_c].map((x) => ({ value: x, label: x }))} />
      </div>
    </Sheet>
  );
}
function EditSheet({ start, onClose }: { start: Partial<Customer>; onClose: () => void }) {
  const t = useT();
  const act = useApp((s) => s.act);
  const can = useCan();
  const b = useBiz();
  const [edit, setEdit] = useState(start);
  const save = () => { if (act((d, a) => saveCustomer(d, a, { ...edit, name: edit.name?.trim(), phone: edit.phone ? normalizePhone(edit.phone) ?? edit.phone : '' }).data, t.saved)) onClose(); };
  return (
    <Sheet open onClose={onClose} title={edit.id ? t.edit : t.add_customer} footer={<Btn big className="w-full" disabled={!edit.name?.trim()} onClick={save}>{t.save}</Btn>}>
      <div className="grid gap-4">
        <Field label={t.name}><input className={inputCls} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label={t.nickname}><input className={inputCls} value={edit.nickname ?? ''} onChange={(e) => setEdit({ ...edit, nickname: e.target.value })} /></Field><Field label={t.phone}><input className={inputCls} inputMode="tel" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field></div>
        <Field label={t.kind} group><Chips label={t.kind} value={edit.kind ?? 'regular'} onChange={(kind) => setEdit({ ...edit, kind })} options={KINDS.map((k) => ({ value: k, label: t[`ck_${k}`] }))} /></Field>
        <Field label={t.birthday}><input type="date" className={inputCls} value={edit.birthday ? `2000-${edit.birthday}` : ''} onChange={(e) => setEdit({ ...edit, birthday: e.target.value ? e.target.value.slice(5) : null })} /></Field>
        <Field label={t.place}><input className={inputCls} value={edit.location_text ?? ''} onChange={(e) => setEdit({ ...edit, location_text: e.target.value })} /></Field>
        <Field label={t.landmark}><input className={inputCls} value={edit.landmark ?? ''} onChange={(e) => setEdit({ ...edit, landmark: e.target.value })} /></Field>
        {!!Object.keys(b.settings.zone_fees).length && <Field label={t.zone} group><Chips label={t.zone} value={edit.zone ?? null} onChange={(zone) => setEdit({ ...edit, zone })} options={Object.keys(b.settings.zone_fees).map((z) => ({ value: z, label: z }))} /></Field>}
        {can('settings') && <Field label={t.credit_limit} hint={t.credit_limit_hint}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh 0" value={edit.credit_limit_kes || ''} onChange={(e) => setEdit({ ...edit, credit_limit_kes: numOf(e.target.value) })} /></Field>}
      </div>
    </Sheet>
  );
}
