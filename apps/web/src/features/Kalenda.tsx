// The calendar (ported from the Naim CRM and the War Room): a month board, the day's list, things that come back by
// themselves, and an alarm for each. The Fruit Agent books, moves and cancels them by a word; this page is for looking.
import { useEffect, useMemo, useState } from 'react';
import { AlarmClock, BellOff, BellRing, CalendarDays, Check, ChevronLeft, ChevronRight, HandCoins, Play, Plus, Repeat as RepeatIcon, ShoppingBasket, Square, Truck, Trash2, Users, Wrench, type LucideIcon } from 'lucide-react';
import { dayWords, dropEvent, eventsFor, eventKind, finishEvent, hhmm, monthGrid, monthName, nextUp, occurrences, repeatWords, saveBusiness, saveEvent, shiftMonth, SOUNDS, type CalendarEvent, type EventKind, type Occurrence, type Repeat, type SoundId } from '@fruit/shared';
import { useApp, useDay, useUser } from '@/lib/store';
import { useBiz, useT } from '@/i18n';
import { IN_APP } from '@/lib/env';
import { askToNotify, notes, playAlarm, stopSound } from '@/lib/phone';
import { alarmSound } from '@/components/AlarmCenter';
import { Btn, Chips, Empty, Field, H2, List, Page, Row, Sheet, Switch, cx, inputCls } from '@/components/ui';

const ICONS: Record<EventKind, LucideIcon> = { buy: ShoppingBasket, pay: HandCoins, order: Truck, service: Wrench, meet: Users, other: CalendarDays };
type Draft = Partial<CalendarEvent> & { title: string; starts_on: string };

export function Kalenda() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const now = useApp((s) => s.now);
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const user = useUser();
  const today = useDay();
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [edit, setEdit] = useState<Draft | null>(null);
  const [sounds, setSounds] = useState(false);
  const [asked, setAsked] = useState(notes());
  const events = useMemo(() => (user ? eventsFor(data, { id: user.id, role: user.role }) : []), [data.calendar_events, user?.id]);
  useEffect(() => { if (intent && /^\d{4}-\d{2}-\d{2}$/.test(intent)) { setDay(intent); setMonth(intent.slice(0, 7)); clearIntent(); } else if (intent === 'new') { setEdit({ title: '', starts_on: today }); clearIntent(); } }, [intent]);
  const grid = useMemo(() => { const g = monthGrid(month); return g[35]!.slice(0, 7) === month ? g : g.slice(0, 35); }, [month]);
  const marks = useMemo(() => { const m = new Map<string, Occurrence[]>(); for (const o of occurrences(events, grid[0]!, grid[grid.length - 1]!)) m.set(o.on, [...(m.get(o.on) ?? []), o]); return m; }, [events, grid]);
  const list = useMemo(() => occurrences(events, day, day), [events, day]);
  const next = nextUp(events, today, hhmm(now), 60);
  const week = [t.d_mon, t.d_tue, t.d_wed, t.d_thu, t.d_fri, t.d_sat, t.d_sun];
  const who = (e: CalendarEvent) => (e.staff_id === null ? t.ev_everyone : e.staff_id === user?.id ? '' : data.staff.find((s) => s.id === e.staff_id)?.name ?? '');
  const Item = ({ o }: { o: Occurrence }) => {
    const I = ICONS[o.event.kind];
    return (
      <div className="flex min-h-[68px] items-center gap-3 py-2.5">
        <button onClick={() => setEdit(o.event)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className={cx('nm-disc h-11 w-11', o.done && 'opacity-50')}><I size={20} /></span>
          <span className="min-w-0 flex-1"><span className={cx('block break-words text-s16 font-semibold leading-snug', o.done && 'text-dim line-through')}>{o.event.title}</span>
            <span className="flex flex-wrap items-center gap-x-2 text-s14 text-dim">{o.at && <span className="num font-semibold text-ink">{o.at}</span>}{o.event.repeat !== 'none' && <span className="inline-flex items-center gap-1"><RepeatIcon size={13} />{repeatWords(o.event, lang)}</span>}{who(o.event) && <span>{who(o.event)}</span>}{!o.event.alarm && <BellOff size={14} aria-label={t.ev_no_alarm} />}</span></span>
        </button>
        <button onClick={() => act((d, a) => finishEvent(d, a, o.event.id, o.on, !o.done), o.done ? undefined : t.done_ok, !o.done)} aria-pressed={o.done} aria-label={`${t.done}: ${o.event.title}`} className={cx('press grid h-12 w-12 shrink-0 place-items-center rounded-full border-2', o.done ? 'border-transparent bg-[var(--success)] text-black' : 'border-edge text-transparent')}><Check size={22} strokeWidth={3} /></button>
      </div>
    );
  };
  return (
    <Page title={t.kalenda} back right={<Btn onClick={() => setEdit({ title: '', starts_on: day < today ? today : day })}><Plus size={18} />{t.add}</Btn>}>
      {next && next.on !== day && (
        <button onClick={() => { setDay(next.on); setMonth(next.on.slice(0, 7)); }} className="deep mb-4 flex w-full items-center gap-3 rounded-panel border border-line bg-surface p-4 text-left shadow-2">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-orange text-black"><AlarmClock size={24} /></span>
          <span className="min-w-0"><span className="block text-s14 text-dim">{t.ev_next}</span><span className="block break-words text-s16 font-bold leading-snug">{next.event.title}</span><span className="block text-s14 text-dim">{dayWords(next.on, today, lang === 'sw')}{next.at ? ` · ${next.at}` : ''}</span></span>
        </button>
      )}
      <section className="nm-card p-3" data-noswipe aria-label={monthName(month, lang)}>
        <div className="flex items-center justify-between">
          <button aria-label={t.ev_before} onClick={() => setMonth(shiftMonth(month, -1))} className="press grid h-12 w-12 place-items-center rounded-full"><ChevronLeft size={24} /></button>
          <button onClick={() => { setMonth(today.slice(0, 7)); setDay(today); }} className="wide min-h-[48px] px-3 text-s20 font-bold" aria-live="polite">{monthName(month, lang)}</button>
          <button aria-label={t.ev_after} onClick={() => setMonth(shiftMonth(month, 1))} className="press grid h-12 w-12 place-items-center rounded-full"><ChevronRight size={24} /></button>
        </div>
        <div className="grid grid-cols-7 text-center text-s14 text-dim" aria-hidden>{week.map((w) => <span key={w} className="py-1">{w}</span>)}</div>
        <div className="grid grid-cols-7">
          {grid.map((d) => {
            const own = marks.get(d) ?? [];
            const open = own.filter((o) => !o.done).length;
            const on = d === day;
            return (
              <button key={d} onClick={() => { setDay(d); if (d.slice(0, 7) !== month) setMonth(d.slice(0, 7)); }} aria-pressed={on} aria-label={`${dayWords(d, today, lang === 'sw')}${own.length ? `, ${t.ev_n(own.length)}` : ''}`} data-day={d}
                className={cx('num relative grid h-12 place-items-center rounded-xl text-s16', on ? 'bg-orange font-extrabold text-black' : d === today ? 'font-extrabold text-accent' : d.slice(0, 7) !== month ? 'text-dim opacity-50' : 'font-medium')}>
                {Number(d.slice(8))}
                {own.length > 0 && <span className="absolute bottom-1 flex gap-[3px]" aria-hidden>{own.slice(0, 3).map((o, i) => <i key={i} className={cx('h-[5px] w-[5px] rounded-full', on ? 'bg-black' : i < open ? 'bg-orange' : 'bg-edge')} />)}</span>}
              </button>
            );
          })}
        </div>
      </section>
      <H2>{day === today ? t.today : dayWords(day, today, lang === 'sw').replace(/^./, (x) => x.toUpperCase())}</H2>
      {list.length ? <List>{list.map((o) => <Item key={`${o.event.id}${o.on}`} o={o} />)}</List> : <Empty text={t.ev_none} icon={<CalendarDays size={22} />} action={<Btn tone="plain" onClick={() => setEdit({ title: '', starts_on: day < today ? today : day })}>{t.ev_book}</Btn>} />}
      <H2>{t.ev_alarm}</H2>
      <List>
        <Row icon={<span className="nm-disc h-11 w-11"><BellRing size={20} /></span>} title={t.ev_sound} sub={(() => { const s = SOUNDS.find((x) => x.id === alarmSound(data))!; return lang === 'sw' ? s.sw : s.en; })()} onClick={() => setSounds(true)} />
        {asked !== 'granted' && asked !== 'none' && <Row icon={<span className="nm-disc nm-tone-warning h-11 w-11"><BellOff size={20} /></span>} title={t.ev_allow} sub={asked === 'denied' ? t.ev_blocked : t.ev_allow_sub} onClick={asked === 'denied' ? undefined : () => void askToNotify().then(setAsked)} />}
      </List>
      <p className="mt-3 text-s14 text-dim">{IN_APP ? t.ev_in_app : t.ev_in_browser}</p>
      {edit && <EventSheet start={edit} onClose={() => setEdit(null)} />}
      {sounds && <SoundSheet onClose={() => setSounds(false)} />}
    </Page>
  );
}
/** Three sounds of our own; tap to hear, and that one rings from then on. */
export function SoundSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const act = useApp((s) => s.act);
  const b = useBiz();
  const owner = useUser()?.role === 'owner';
  const now = useApp((s) => alarmSound(s.data));
  const [on, setOn] = useState<SoundId | null>(null);
  useEffect(() => () => stopSound(), []);
  const play = (id: SoundId) => {
    if (on === id) { stopSound(); setOn(null); return; }
    setOn(id); void playAlarm(id); setTimeout(() => setOn((x) => (x === id ? null : x)), 2700);
    if (owner && id !== now) act((d, a) => saveBusiness(d, a, { settings: { ...b.settings, alarm_sound: id } }));
  };
  return (
    <Sheet open onClose={onClose} title={t.ev_sound}>
      <div className="grid gap-3" role="radiogroup" aria-label={t.ev_sound}>
        {SOUNDS.map((s) => (
          <button key={s.id} role="radio" aria-checked={now === s.id} onClick={() => play(s.id)} className={cx('press flex min-h-[80px] items-center gap-4 rounded-panel border-2 p-4 text-left', now === s.id ? 'border-orange tint-orange' : 'border-line bg-surface')}>
            <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-full', on === s.id ? 'listening bg-orange text-black' : 'bg-sunk text-accent')}>{on === s.id ? <Square size={18} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</span>
            <span className="min-w-0 flex-1"><span className="block text-s16 font-bold">{lang === 'sw' ? s.sw : s.en}</span><span className="block text-s14 text-dim">{s.about[lang === 'sw' ? 1 : 0]}</span></span>
            {now === s.id && <Check size={22} className="shrink-0 text-accent" strokeWidth={3} />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
function EventSheet({ start, onClose }: { start: Draft; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const act = useApp((s) => s.act);
  const staff = useApp((s) => s.data.staff);
  const me = useUser()!;
  const [e, setE] = useState<Draft>(start);
  const set = (x: Partial<CalendarEvent>) => setE((y) => ({ ...y, ...x }));
  const every = e.repeat_every ?? 1;
  const whose = e.staff_id === null ? 'all' : e.staff_id ?? me.id;
  const save = () => { if (act((d, a) => saveEvent(d, a, { ...e, kind: e.kind ?? eventKind(e.title) }).data, start.id ? t.saved : t.ev_booked, true)) onClose(); };
  return (
    <Sheet open onClose={onClose} title={start.id ? t.edit : t.ev_book} footer={<div className="flex gap-2">{start.id && <Btn big tone="plain" ariaLabel={t.delete} onClick={() => { if (act((d, a) => dropEvent(d, a, start.id!), t.ev_dropped, true)) onClose(); }}><Trash2 size={22} /></Btn>}<Btn big className="flex-1" disabled={!e.title.trim() || !e.starts_on} onClick={save}>{t.save}</Btn></div>}>
      <div className="grid gap-4">
        <Field label={t.ev_what}><input className={inputCls} value={e.title} placeholder={t.ev_what_ph} onChange={(x) => set({ title: x.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label={t.day}><input type="date" className={inputCls} value={e.starts_on} onChange={(x) => set({ starts_on: x.target.value })} /></Field><Field label={t.time}><input type="time" className={inputCls} value={e.start_time ?? ''} onChange={(x) => set({ start_time: x.target.value || null })} /></Field></div>
        <Field label={t.ev_repeat} group><Chips<Repeat> label={t.ev_repeat} value={e.repeat ?? 'none'} onChange={(repeat) => set({ repeat, repeat_every: repeat === 'every' ? Math.max(2, every) : 1 })} options={(['none', 'daily', 'weekly', 'monthly', 'every', 'yearly'] as const).map((r) => ({ value: r, label: t[`rp_${r}`] }))} /></Field>
        {e.repeat === 'every' && <Field label={t.ev_every_n}><input className={cx(inputCls, 'num')} inputMode="numeric" value={every} onChange={(x) => set({ repeat_every: Math.max(1, Number(x.target.value.replace(/\D/g, '')) || 1) })} /></Field>}
        <Switch label={t.ev_alarm} sub={e.alarm === false ? t.ev_no_alarm : e.start_time ? undefined : t.ev_six} on={e.alarm ?? true} onChange={(alarm) => set({ alarm })} />
        {e.alarm !== false && <>
          <Field label={t.ev_ring} group><Chips label={t.ev_ring} value={String(e.alarm_before ?? 0)} onChange={(v) => set({ alarm_before: Number(v) })} options={[['0', t.ev_at_time], ['15', t.ev_min(15)], ['60', t.ev_hour], ['1440', t.ev_day]].map(([value, label]) => ({ value: value!, label: label! }))} /></Field>
          <Field label={t.ev_early} group><Chips label={t.ev_early} value={String(e.remind_days?.[0] ?? 0)} onChange={(v) => set({ remind_days: v === '0' ? [] : [Number(v)] })} options={[['0', t.no], ['1', t.ev_days(1)], ['3', t.ev_days(3)], ['5', t.ev_days(5)]].map(([value, label]) => ({ value: value!, label: label! }))} /></Field>
          <Field label={t.ev_sound} group><Chips label={t.ev_sound} value={e.alarm_sound ?? 'usual'} onChange={(v) => { const s = v === 'usual' ? null : (v as SoundId); set({ alarm_sound: s }); if (s) void playAlarm(s); else stopSound(); }} options={[{ value: 'usual', label: t.ev_usual }, ...SOUNDS.map((s) => ({ value: s.id as string, label: lang === 'sw' ? s.sw : s.en }))]} /></Field>
        </>}
        {me.role === 'owner' && staff.length > 1 && <Field label={t.ev_whom} group><Chips label={t.ev_whom} value={whose} onChange={(v) => set({ staff_id: v === 'all' ? null : v })} options={[{ value: me.id, label: t.ev_me }, { value: 'all', label: t.ev_everyone }, ...staff.filter((s) => s.active && s.id !== me.id).map((s) => ({ value: s.id, label: s.name }))]} /></Field>}
        <Field label={t.note}><textarea className={cx(inputCls, 'min-h-[88px] py-3')} value={e.notes ?? ''} onChange={(x) => set({ notes: x.target.value })} /></Field>
      </div>
    </Sheet>
  );
}
