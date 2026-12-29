// People who work here and what each may do, and messages waiting for the owner (section 8 item 14, section 7.8).
import { useEffect, useState } from 'react';
import { Camera, KeyRound, Plus, Send, Smartphone, Trash2 } from 'lucide-react';
import { ACTION_GROUPS, allowedActions, can as roleCan, canUser, normalizePhone, saveStaff, setMessage, waLink, type Action, type Role, type Staff } from '@fruit/shared';
import { useApp, useUser } from '@/lib/store';
import { momentText, useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { savePin, validPin } from '@/lib/pin';
import { pickPhoto } from '@/lib/photo';
import { Avatar } from '@/components/Chrome';
import { PinPad } from '@/components/PinPad';
import { WhatsAppIcon } from '@/components/ServiceIcons';
import { Btn, Card, Empty, Field, H2, List, Page, Pill, Row, Segmented, Sheet, Switch, inputCls } from '@/components/ui';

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
