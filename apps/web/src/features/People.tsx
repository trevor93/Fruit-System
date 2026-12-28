// Customers, people who work here, and messages waiting for the owner (section 8 item 14, section 7.8).
import { useEffect, useMemo, useState } from 'react';
import { Camera, Contact, KeyRound, Plus, Search, Send, Smartphone, Trash2 } from 'lucide-react';
import {
  ACTION_GROUPS, allowedActions, balances, can as roleCan, canUser, findByName, kes, normalizePhone, saveCustomer, saveStaff, setMessage, waLink,
  type Action, type Customer, type CustomerKind, type Role, type Staff,
} from '@fruit/shared';
import { useApp, useCan, useUser } from '@/lib/store';
import { momentText, useBiz, useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { savePin, validPin } from '@/lib/pin';
import { pickPhoto } from '@/lib/photo';
import { Avatar } from '@/components/Chrome';
import { PinPad } from '@/components/PinPad';
import { WhatsAppIcon } from '@/components/ServiceIcons';
import { CustomerSheet, PaymentSheet } from './Madeni';
import { Btn, Card, Chips, Empty, Field, H2, List, Page, Pill, Row, Segmented, Sheet, Switch, cx, inputCls, numOf } from '@/components/ui';

const KINDS: CustomerKind[] = ['regular', 'office', 'hotel', 'school', 'event', 'reseller', 'walk_in'];
type Picked = Array<{ name?: string[]; tel?: string[] }>;
export function Wateja() {
  const t = useT();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const can = useCan();
  const b = useBiz();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Customer> | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const bal = useMemo(() => balances(data.credit_ledger), [data.credit_ledger]);
  const rows = (q.trim() ? findByName(data.customers, q, (c) => [c.name, c.nickname]) : [...data.customers].sort((x, y) => x.name.localeCompare(y.name))).slice(0, 200);
  const contacts = (navigator as unknown as { contacts?: { select: (p: string[], o: object) => Promise<Picked> } }).contacts;
  const addMany = (people: Array<{ name: string; phone: string }>) => {
    const known = new Set(data.customers.map((c) => c.phone).filter(Boolean));
    const fresh = people.filter((p) => p.name.trim() && !(p.phone && known.has(normalizePhone(p.phone) ?? '-')));
    if (!fresh.length) { toast(t.none_new, 'warn'); return; }
    act((d, a) => fresh.reduce((x, p) => saveCustomer(x, a, { name: p.name.trim().slice(0, 60), phone: normalizePhone(p.phone) ?? '' }).data, d), t.added_n(fresh.length));
  };
  const save = () => { if (edit && act((d, a) => saveCustomer(d, a, { ...edit, name: edit.name?.trim(), phone: edit.phone ? normalizePhone(edit.phone) ?? edit.phone : '' }).data, t.saved)) setEdit(null); };
  return (
    <Page title={t.wateja} back right={<Btn onClick={() => setEdit({ name: '' })}><Plus size={18} />{t.add}</Btn>}>
      <label className="relative mb-3 block"><span className="sr-only">{t.find_customer}</span><Search size={20} className="absolute left-3 top-3.5 text-dim" /><input type="search" className={cx(inputCls, 'pl-10')} placeholder={t.find_customer} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {!data.customers.length ? <Empty text={t.no_customers} action={<Btn onClick={() => setEdit({ name: '' })}>{t.first_customer}</Btn>} /> : <List>{rows.map((c) => <Row key={c.id} icon={<Avatar name={c.name} size={40} tone="neutral" />} title={c.name} sub={[t[`ck_${c.kind}`], c.location_text].filter(Boolean).join(' · ')} value={(bal.get(c.id) ?? 0) > 0 ? kes(bal.get(c.id) ?? 0) : undefined} tone="rot" onClick={() => setOpen(c.id)} />)}</List>}
      <div className="mt-4 grid gap-1">
        {contacts && <Btn tone="quiet" onClick={() => void contacts.select(['name', 'tel'], { multiple: true }).then((r) => addMany(r.map((x) => ({ name: x.name?.[0] ?? '', phone: x.tel?.[0] ?? '' })))).catch(() => undefined)}><Contact size={18} />{t.from_contacts}</Btn>}
        <Btn tone="quiet" onClick={() => setPaste('')}>{t.paste_list}</Btn>
      </div>
      {!edit && <CustomerSheet id={open} onClose={() => setOpen(null)} onPay={(id) => { setOpen(null); setPay(id); }} onEdit={(c) => { setOpen(null); setEdit(c); }} />}
      <PaymentSheet id={pay} onClose={() => setPay(null)} />
      {edit && (
        <Sheet open onClose={() => setEdit(null)} title={edit.id ? t.edit : t.add_customer} footer={<Btn big className="w-full" disabled={!edit.name?.trim()} onClick={save}>{t.save}</Btn>}>
          <div className="grid gap-4">
            <Field label={t.name}><input className={inputCls} value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3"><Field label={t.nickname}><input className={inputCls} value={edit.nickname ?? ''} onChange={(e) => setEdit({ ...edit, nickname: e.target.value })} /></Field><Field label={t.phone}><input className={inputCls} inputMode="tel" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field></div>
            <Field label={t.kind} group><Chips label={t.kind} value={edit.kind ?? 'regular'} onChange={(kind) => setEdit({ ...edit, kind })} options={KINDS.map((k) => ({ value: k, label: t[`ck_${k}`] }))} /></Field>
            <Field label={t.place}><input className={inputCls} value={edit.location_text ?? ''} onChange={(e) => setEdit({ ...edit, location_text: e.target.value })} /></Field>
            <Field label={t.landmark}><input className={inputCls} value={edit.landmark ?? ''} onChange={(e) => setEdit({ ...edit, landmark: e.target.value })} /></Field>
            {!!Object.keys(b.settings.zone_fees).length && <Field label={t.zone} group><Chips label={t.zone} value={edit.zone ?? null} onChange={(zone) => setEdit({ ...edit, zone })} options={Object.keys(b.settings.zone_fees).map((z) => ({ value: z, label: z }))} /></Field>}
            {can('settings') && <Field label={t.credit_limit} hint={t.credit_limit_hint}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh 0" value={edit.credit_limit_kes || ''} onChange={(e) => setEdit({ ...edit, credit_limit_kes: numOf(e.target.value) })} /></Field>}
          </div>
        </Sheet>
      )}
      {paste !== null && (
        <Sheet open onClose={() => setPaste(null)} title={t.paste_list} footer={<Btn big className="w-full" disabled={!paste.trim()} onClick={() => { addMany(paste.split('\n').map((l) => { const phone = /(\+?\d[\d\s-]{7,})/.exec(l)?.[1] ?? ''; return { phone, name: l.replace(phone, '').replace(/[,;\t]+/g, ' ').trim() }; })); setPaste(null); }}>{t.add}</Btn>}>
          <Field label={t.paste_hint}><textarea className={cx(inputCls, 'min-h-[200px] py-3')} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Mama Achieng 0712 345 678\nBaba Kevin 0722 000 111'} /></Field>
        </Sheet>
      )}
    </Page>
  );
}

const ALL: Action[] = ACTION_GROUPS.flatMap((g) => g.actions);
export function Wafanyakazi() {
  const t = useT();
  const staff = useApp((s) => s.data.staff);
  const [edit, setEdit] = useState<Partial<Staff> | null>(null);
  return (
    <Page title={t.wafanyakazi} back right={<Btn onClick={() => setEdit({ name: '', role: 'seller', active: true, permissions: {} })}><Plus size={18} />{t.add}</Btn>}>
      <List>{staff.map((s) => <Row key={s.id} className={s.active ? '' : 'opacity-60'} icon={<Avatar name={s.name} photo={s.photo} size={44} />} title={s.name} sub={[t[`role_${s.role}`], s.role === 'owner' ? t.sees_all : s.active ? t.may_do(allowedActions(s).length, ALL.length) : t.switched_off].join(' · ')} onClick={() => setEdit(s)} />)}</List>
      {edit && <StaffSheet start={edit} onClose={() => setEdit(null)} />}
      {LIVE && <PhoneCode />}
    </Page>
  );
}
function PhoneCode() {
  const t = useT();
  const toast = useApp((s) => s.toast);
  const [code, setCode] = useState<string | null>(null);
  return (
    <>
      <H2>{t.other_phone}</H2>
      <Card><p className="text-s16 text-dim">{t.other_phone_hint}</p>{code ? <p className="narrow mt-3 text-s28 font-extrabold text-accent">{code}</p> : <Btn tone="plain" className="mt-3" onClick={() => void import('@/lib/cloud').then((m) => m.deviceCode()).then((r) => (r.code ? setCode(r.code) : toast(r.error ?? t.try_again, 'err')))}><Smartphone size={18} />{t.make_code}</Btn>}</Card>
    </>
  );
}
function StaffSheet({ start, onClose }: { start: Partial<Staff>; onClose: () => void }) {
  const t = useT();
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const me = useUser();
  const [s, setS] = useState(start);
  const [pin, setPin] = useState<string | null>(start.id ? null : '');
  const [busy, setBusy] = useState(false);
  const role = (s.role ?? 'seller') as Role;
  const who = { role, permissions: s.permissions ?? {}, active: s.active ?? true };
  const save = async () => {
    let id = '';
    if (!act((d, a) => { const r = saveStaff(d, a, { ...s, name: s.name?.trim(), phone: s.phone ? normalizePhone(s.phone) ?? s.phone : '' }); id = r.id; return r.data; })) return;
    if (pin && validPin(pin)) {
      setBusy(true);
      if (LIVE) { const r = await (await import('@/lib/cloud')).setStaffPin(id, pin); if (r.error) { setBusy(false); toast(r.error, 'err'); return; } }
      await savePin(id, pin);
      setBusy(false);
    }
    toast(t.saved);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={s.id ? s.name || t.edit : t.add_staff} footer={<Btn big className="w-full" disabled={busy || !s.name?.trim() || (pin !== null && !validPin(pin) && !s.id)} onClick={() => void save()}>{busy ? t.wait : t.save}</Btn>}>
      <div className="grid gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={s.name || '?'} photo={s.photo} size={64} />
          <label className="press flex min-h-[48px] cursor-pointer items-center gap-2 text-s16 font-bold text-accent"><Camera size={20} />{t.photo}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickPhoto(f).then((photo) => setS((x) => ({ ...x, photo }))).catch(() => toast(t.photo_bad, 'err')); }} /></label>
          {s.photo && <button aria-label={t.delete} onClick={() => setS({ ...s, photo: null })} className="press grid h-12 w-12 place-items-center text-dim"><Trash2 size={20} /></button>}
        </div>
        <Field label={t.name}><input className={inputCls} value={s.name ?? ''} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field>
        <Field label={t.phone}><input className={inputCls} inputMode="tel" value={s.phone ?? ''} onChange={(e) => setS({ ...s, phone: e.target.value })} /></Field>
        <Segmented label={t.role} value={role} onChange={(r) => setS({ ...s, role: r, permissions: {} })} options={(['seller', 'delivery', 'owner'] as Role[]).map((r) => ({ value: r, label: t[`role_${r}`] }))} />
        {role !== 'owner' && ACTION_GROUPS.map((g) => (
          <div key={g.group}><h3 className="text-s14 font-semibold text-dim">{t[`pg_${g.group}`]}</h3>{g.actions.map((x) => <Switch key={x} label={t[`p_${x}` as 'p_sell']} on={canUser(who, x)} onChange={(v) => setS({ ...s, permissions: { ...s.permissions, [x]: v === roleCan(role, x) ? undefined : v } as Staff['permissions'] })} />)}</div>
        ))}
        {role !== 'owner' && <Field label={t.food_cert_until}><input type="date" className={inputCls} value={s.food_cert_expires_on ?? ''} onChange={(e) => setS({ ...s, food_cert_expires_on: e.target.value || null })} /></Field>}
        {pin === null ? <Btn tone="plain" onClick={() => setPin('')}><KeyRound size={18} />{t.new_pin}</Btn> : <div><p className="text-center text-s16 font-bold">{t.choose_pin}</p><PinPad value={pin} onChange={setPin} /></div>}
        {s.id && s.id !== me?.id && <Switch label={t.account_on} sub={t.account_hint} on={s.active ?? true} onChange={(active) => setS({ ...s, active })} />}
      </div>
    </Sheet>
  );
}

/** Drafts wait here until the owner sends them (9.2): nothing goes to a customer by itself. */
export function Outbox() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const [tab, setTab] = useState<'draft' | 'sent'>('draft');
  const rows = data.outbox.filter((o) => !o.deleted_at && (tab === 'draft' ? o.status === 'draft' || o.status === 'approved' : o.status === 'sent' || o.status === 'failed')).slice(-60).reverse();
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);
  return (
    <Page title={t.outbox} back>
      <Segmented label={t.outbox} value={tab} onChange={setTab} options={[{ value: 'draft', label: t.waiting }, { value: 'sent', label: t.sent }]} />
      <div className="mt-4 grid gap-3">
        {!rows.length && <Empty text={tab === 'draft' ? t.no_drafts : t.none_here} />}
        {rows.map((m) => (
          <Card key={m.id}>
            <div className="flex items-center justify-between gap-2"><p className="text-s16 font-bold">{data.customers.find((c) => c.id === m.customer_id)?.name ?? m.to_phone}</p><Pill tone={m.status === 'failed' ? 'rot' : m.status === 'sent' ? 'leaf' : 'orange'}>{t[`pu_${m.purpose}`]}</Pill></div>
            <p className="mt-1 whitespace-pre-line break-words text-s16">{m.body}</p>
            <p className="mt-1 text-s14 text-dim">{momentText(lang, m.created_at)}</p>
            {tab === 'draft' && <div className="mt-3 grid grid-cols-2 gap-2"><Btn tone="plain" onClick={() => act((d, a) => setMessage(d, a, m.id, 'dropped'), t.deleted)}><Trash2 size={18} />{t.delete}</Btn>{m.to_phone ? <a href={waLink(m.to_phone, m.body)} target="_blank" rel="noreferrer" onClick={() => act((d, a) => setMessage(d, a, m.id, 'sent'))} className="nm-btn nm-btn-touch nm-btn-primary"><WhatsAppIcon className="h-5 w-5" />{t.send}</a> : <Btn disabled><Send size={18} />{t.no_phone}</Btn>}</div>}
          </Card>
        ))}
      </div>
    </Page>
  );
}
