// Lock screen (section 8 item 19): choose who you are, type the PIN. Works without a network.
import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useApp } from '@/lib/store';
import { useBiz, useT } from '@/i18n';
import { DEMO, LIVE } from '@/lib/env';
import { checkPin, hasPin, savePin, validPin } from '@/lib/pin';
import { Avatar } from '@/components/Chrome';
import { PinPad } from '@/components/PinPad';
import { Wordmark } from '@/brand/Logo';
import { PACKS } from '@/brand/packs';
import { InstallApp } from '@/components/InstallApp';

const DEMO_PINS = { owner: '1234', seller: '1111', delivery: '3333' } as const;
export function LangButton() {
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  return <button onClick={() => setLang(lang === 'sw' ? 'en' : 'sw')} className="press min-h-[48px] shrink-0 rounded-xl border border-line px-4 text-s14 font-bold">{lang === 'sw' ? 'English' : 'Kiswahili'}</button>;
}

export function Lock() {
  const t = useT();
  const b = useBiz();
  const lang = useApp((s) => s.lang);
  const staff = useApp((s) => s.data.staff).filter((x) => x.active);
  const signIn = useApp((s) => s.signIn);
  const [who, setWho] = useState<string | null>(staff.length === 1 ? staff[0]!.id : null);
  const [pin, setPin] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'wrong' | 'locked' | 'offline' | 'new'>('idle');
  const [first, setFirst] = useState('');
  const person = staff.find((x) => x.id === who);
  // On this phone only: a person with no PIN yet chooses one now (the owner added them a moment ago).
  useEffect(() => { if (person && !LIVE) void hasPin(person.id).then((h) => setState(h ? 'idle' : 'new')); }, [person?.id]);

  const type = async (v: string) => {
    if (state === 'busy') return;
    setPin(v);
    if (state !== 'new') setState('idle');
    if (!person || !validPin(v)) return;
    if (state === 'new') {
      if (!first) { setFirst(v); setPin(''); return; }
      if (first !== v) { setFirst(''); setPin(''); useApp.getState().toast(t.pin_mismatch, 'err'); return; }
      await savePin(person.id, v);
      signIn(person.id);
      return;
    }
    setState('busy');
    const r = LIVE ? await (await import('@/lib/cloud')).signInWithPin(person.id, v) : await checkPin(person.id, v);
    if (r === 'ok') { signIn(person.id); return; }
    navigator.vibrate?.(120);
    setPin('');
    setState(r === 'locked' ? 'locked' : r === 'none' ? 'offline' : 'wrong');
  };
  const line = PACKS[b.brand_key]?.line[lang === 'sw' ? 1 : 0];
  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[440px] flex-col px-5 pb-safe pt-safe">
      <div className="flex items-center justify-between gap-3 pt-4"><Wordmark name={b.name} brand={b.brand_key} size={24} /><LangButton /></div>
      {line && <p className="mt-1 text-s16 text-dim">{line}</p>}
      {!person ? (
        <div className="mt-auto pb-6 pt-8">
          <h1 className="wide mb-3 text-s28 font-extrabold">{t.lock_who}</h1>
          <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {staff.map((s) => (
              <button key={s.id} data-role={s.role} onClick={() => { setWho(s.id); setPin(''); setState('idle'); setFirst(''); }} className="press flex min-h-[72px] w-full items-center gap-3 px-4 text-left">
                <Avatar name={s.name} photo={s.photo} size={44} />
                <span className="min-w-0 flex-1"><span className="block truncate text-s20 font-bold">{s.name}</span><span className="block text-s14 text-dim">{t[`role_${s.role}`]}</span></span>
                {DEMO && <span className="num rounded-md bg-sunk px-2 py-1 text-s14 text-dim">{DEMO_PINS[s.role]}</span>}
              </button>
            ))}
          </div>
          <InstallApp />
        </div>
      ) : (
        <div className="mt-auto pb-6 pt-6">
          {staff.length > 1 && <button onClick={() => { setWho(null); setPin(''); }} className="press -ml-2 mb-2 flex min-h-[48px] items-center gap-1 text-s16 font-semibold text-accent"><ChevronLeft size={20} />{t.switch_user}</button>}
          <div className="flex items-center gap-3"><Avatar name={person.name} photo={person.photo} size={52} /><h1 className="wide min-w-0 truncate text-s28 font-extrabold">{person.name}</h1></div>
          <p className="mt-2 text-s16 text-dim" role={state === 'idle' ? undefined : 'alert'}>
            {state === 'new' ? (first ? t.pin_again : t.pin_new) : state === 'wrong' ? <span className="font-bold text-rot">{t.lock_wrong}</span> : state === 'locked' ? <span className="font-bold text-rot">{t.lock_locked}</span> : state === 'offline' ? <span className="font-bold text-rot">{t.lock_offline}</span> : t.lock_title}
          </p>
          <PinPad value={pin} onChange={(v) => void type(v)} wrong={state === 'wrong'} />
        </div>
      )}
    </div>
  );
}
