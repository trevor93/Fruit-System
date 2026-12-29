// The calendar's alarms, on every screen. In the Android app the coming weeks are handed to the phone, which rings them as
// real alarms with the app closed and the screen locked, together with the day's own messages (morning, noon, closing).
// Anywhere else the open page rings them itself, on a loop, until they are answered.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { AlarmClock, Check, Timer } from 'lucide-react';
import { addDays, at, biz, businessDay, dueNow, finishEvent, hhmm, phoneAlarms, repeatWords, ringsFor, type FruitData, type Lang, type Occurrence, type PhoneAlarm, type SoundId } from '@fruit/shared';
import { useApp, useUser } from '@/lib/store';
import { useT } from '@/i18n';
import { handAlarms, nativeAlarms, notify, playAlarm, stopSound } from '@/lib/phone';
import { care, useLocked } from '@/lib/care';
import { Btn } from './ui';

const SNOOZE = 10 * 60_000;
export const alarmSound = (d: FruitData): SoundId => d.businesses[0]?.settings.alarm_sound ?? 'soko_bell';
/** The owner's three messages of the day, set on the phone ahead of time, so they come with no network and the app closed. */
function dayMessages(d: FruitData, now: Date, lang: Lang, name: string): PhoneAlarm[] {
  const b = biz(d);
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  const today = businessDay(now, b.business_day_start);
  const day: Array<[string, string, string, string]> = [
    [b.settings.brief_times.dawn, L(`Good morning, ${name}`, `Habari za asubuhi, ${name}`), L('Your buying list is ready. Ask me what to buy.', 'Orodha yako ya kununua iko tayari. Niulize ununue nini.'), '/?go=nunua'],
    [b.settings.brief_times.midday, L('What must sell today', 'Ya kuuza leo'), L('Look at the fruit that is ready now, before the evening rush.', 'Angalia matunda yaliyoiva, kabla ya wateja wa jioni.'), '/?go=stoo'],
    [b.settings.brief_times.evening, L('Time to close the day', 'Muda wa kufunga siku'), L('Count the box and tell me how much is in it.', 'Hesabu kasha uniambie kuna ngapi.'), '/?ask=1'],
  ];
  return Array.from({ length: 14 }, (_, i) => addDays(today, i)).flatMap((on) => day.map(([time, title, body, link], k) => ({ at: Date.parse(at(on, time)), title, body, tag: `day-${on}-${k}`, urgent: false, alarm: false, link }))).filter((x) => x.at > now.getTime());
}

export function AlarmCenter() {
  const t = useT();
  const user = useUser();
  const data = useApp((s) => s.data);
  const lang = useApp((s) => s.lang);
  const act = useApp((s) => s.act);
  const [ringing, setRinging] = useState<Occurrence | null>(null);
  const snoozed = useRef<Array<{ o: Occurrence; at: number }>>([]);
  const rung = useRef(new Set<string>());
  const locked = useLocked(); // the care plan is unpaid: nothing rings until it is paid (D69)
  const events = data.calendar_events;
  const sound = data.businesses.length ? alarmSound(data) : 'soko_bell';
  const brief = data.businesses[0]?.settings.brief_times;

  useEffect(() => {
    if (!nativeAlarms() || !user) return;
    if (locked) return handAlarms([]);
    const send = () => { const now = new Date(); const own = phoneAlarms(ringsFor(data, user.id), now, lang, sound); handAlarms([...own, ...(user.role === 'owner' ? dayMessages(data, now, lang, user.name.split(' ')[0] ?? '') : [])].sort((a, b) => a.at - b.at).slice(0, 110)); };
    send();
    const every = setInterval(send, 3_600_000);
    return () => clearInterval(every);
  }, [events, sound, lang, user?.id, brief, locked]);

  useEffect(() => {
    if (nativeAlarms() || !user || locked) return setRinging(null);
    const look = () => {
      const now = new Date();
      const late = snoozed.current.find((x) => x.at <= now.getTime());
      const due = late?.o ?? dueNow(ringsFor(useApp.getState().data, user.id), now).find((o) => !rung.current.has(`${o.event.id}|${o.on}`));
      if (!due) return;
      snoozed.current = snoozed.current.filter((x) => x.o !== due);
      rung.current.add(`${due.event.id}|${due.on}`);
      setRinging((r) => r ?? due);
    };
    look();
    const every = setInterval(look, 5_000);
    return () => clearInterval(every);
  }, [user?.id, locked]);
  useEffect(() => {
    if (!ringing) return;
    void playAlarm(ringing.event.alarm_sound ?? sound, true);
    if (document.hidden) void notify(`${ringing.at ?? ''} ${ringing.event.title}`.trim(), ringing.event.notes || t.in_calendar, `cal-${ringing.event.id}`, '/?go=kalenda', true);
    const stop = setTimeout(() => setRinging(null), SNOOZE);
    return () => { clearTimeout(stop); stopSound(); };
  }, [ringing]);
  // a payment notice steps aside while an alarm rings, so it can be answered; the lock never does
  const rings = !!ringing;
  useEffect(() => { care.hold(rings); return () => care.hold(false); }, [rings]);
  if (!ringing) return null;
  const e = ringing.event;
  return createPortal(
    <motion.div role="alertdialog" aria-modal="true" aria-label={e.title} data-testid="alarm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="deep lamp-top fixed inset-0 z-[90] flex flex-col bg-ground px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+48px)] text-center">
      <div className="grid flex-1 content-center justify-items-center gap-5">
        <span className="listening grid h-28 w-28 place-items-center rounded-full bg-orange text-black"><AlarmClock size={56} strokeWidth={2} /></span>
        <p className="narrow text-[64px] font-extrabold leading-none">{ringing.at ?? hhmm(Date.now())}</p>
        <h2 className="wide max-w-[18ch] text-[32px] font-extrabold leading-tight">{e.title}</h2>
        {(e.notes || e.repeat !== 'none') && <p className="max-w-[32ch] text-s16 text-dim">{[e.notes, repeatWords(e, lang)].filter(Boolean).join(' · ')}</p>}
      </div>
      <div className="mx-auto grid w-full max-w-[420px] gap-3">
        <Btn big onClick={() => { act((d, a) => finishEvent(d, a, e.id, ringing.on), t.done_ok); setRinging(null); }}><Check size={22} />{e.kind === 'pay' ? t.paid : t.done}</Btn>
        <div className="grid grid-cols-2 gap-3"><Btn tone="plain" onClick={() => { snoozed.current.push({ o: ringing, at: Date.now() + SNOOZE }); setRinging(null); }}><Timer size={18} />{t.snooze_10}</Btn><Btn tone="plain" onClick={() => setRinging(null)}>{t.stop}</Btn></div>
      </div>
    </motion.div>, document.body);
}
