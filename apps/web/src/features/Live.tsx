// A live talk with the Fruit Agent, on any screen: it listens, does the job, answers aloud and listens again, with no
// button in between. Money that comes in meanwhile is said as part of the talk. Everything it does is ticked off below.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Check, Keyboard, Mic, MicOff, PhoneOff } from 'lucide-react';
import { dayLine, type Chip, type Said } from '@fruit/shared';
import { useApp, useUser } from '@/lib/store';
import { useT } from '@/i18n';
import { press, sayAloud, send, tell } from '@/lib/assistant';
import { useAgentOn } from '@/lib/care';
import { useBackClose } from '@/lib/backstack';
import { useDialogFocus } from '@/lib/focus';
import { ring } from '@/lib/phone';
import { canListen, hush, listenOnce } from '@/lib/voice';
import { useNudges } from '@/components/AgentRunner';
import { HermesIcon } from '@/components/ServiceIcons';
import { cx } from '@/components/ui';

const VoiceOrb = lazy(async () => ({ default: (await import('@/naim/show.js')).VoiceOrb }));
type State = 'idle' | 'listening' | 'thinking' | 'speaking';

export function Live() {
  const live = useApp((s) => s.live);
  const on = useAgentOn();
  return createPortal(<AnimatePresence>{live && on && <Session key="live" />}</AnimatePresence>, document.body);
}

function Session() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const user = useUser();
  const [state, setState] = useState<State>('idle');
  const [words, setWords] = useState('');
  const [mine, setMine] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [chips, setChips] = useState<Chip[]>([]);
  const [muted, setMuted] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [trouble, setTrouble] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const turn = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const quiet = useRef({ muted: false, typing: false });
  quiet.current = { muted, typing };
  const end = useCallback(() => useApp.setState({ live: false }), []);
  const box = useDialogFocus<HTMLDivElement>(true);
  useBackClose(true, end);

  const speakIt = useCallback(async (x: string) => { setMine(false); setWords(x); setState('speaking'); await sayAloud(x, useApp.getState().lang); }, []);
  const show = useCallback(async (said: Said[]) => {
    if (!alive.current || !said.length) return;
    const wrote = said.filter((x) => x.wrote).map((x) => x.text.split('. ')[0]!.replace(/\n.*/s, ''));
    if (wrote.length) setDone((d) => [...wrote.reverse(), ...d].slice(0, 8));
    const last = said[said.length - 1]!;
    setChips(last.confirm ? [{ label: useApp.getState().lang === 'sw' ? 'Ndiyo' : 'Yes', say: useApp.getState().lang === 'sw' ? 'Ndiyo' : 'Yes' }, { label: useApp.getState().lang === 'sw' ? 'Hapana' : 'No', say: useApp.getState().lang === 'sw' ? 'Hapana' : 'No' }, ...(last.chips ?? [])] : last.chips ?? []);
    await speakIt(said.map((x) => x.text).join('\n'));
  }, [speakIt]);
  /** Listen until they stop speaking, do it, answer, and listen again. Six silences in a row and it rests. */
  const listen = useCallback(async () => {
    turn.current?.abort();
    const me = (turn.current = new AbortController());
    for (let silent = 0; alive.current && !me.signal.aborted && !quiet.current.muted && silent < 6;) {
      setState('listening');
      try {
        const heard = await listenOnce(useApp.getState().lang, (w) => { if (!me.signal.aborted) { setMine(true); setWords(w); } }, me.signal);
        if (me.signal.aborted || !alive.current) return;
        if (!heard) { silent++; await new Promise((r) => setTimeout(r, 250)); continue; }
        silent = 0;
        setMine(true); setWords(heard); setState('thinking'); setChips([]);
        await show(await send(heard));
        if (me.signal.aborted) return;
      } catch (e) {
        if (me.signal.aborted || !alive.current) return;
        const why = e instanceof Error ? e.message : '';
        setTrouble(/not-allowed|service|audio/.test(why) ? t.ms_mic_blocked : why === 'network' ? t.ms_mic_network : t.live_no_ears);
        setTyping(true);
        break;
      }
    }
    if (alive.current && !me.signal.aborted) setState('idle');
  }, [show, t]);
  const act = useCallback(async (think: () => Promise<Said[]>) => {
    turn.current?.abort(); hush(); setTrouble(null); setState('thinking'); setChips([]);
    await show(await think());
    if (alive.current && canListen() && !quiet.current.muted && !quiet.current.typing) void listen(); else if (alive.current) setState('idle');
  }, [show, listen]);

  // It opens the talk itself: how the day stands, and the first thing it needs.
  const list = useNudges();
  const seen = useRef(new Set(list.map((n) => n.key)));
  useEffect(() => {
    alive.current = true;
    const s = useApp.getState();
    const a = s.actor();
    const first = list.find((n) => n.kind === 'payment') ?? list[0];
    if (first) { useApp.setState((x) => ({ told: [...new Set([...x.told, first.key])] })); tell(first); setChips(first.chips); }
    void (async () => {
      await speakIt([t.live_hello(user?.name.split(' ')[0] ?? ''), first?.urgent || !a ? '' : dayLine(s.data, new Date(), s.lang, a), first ? `${first.title}. ${first.kind === 'payment' ? t.what_bought : first.body}` : t.live_ready].filter(Boolean).join(' '));
      if (!alive.current) return;
      if (canListen()) void listen(); else { setTyping(true); setTrouble(t.live_no_ears); setState('idle'); }
    })();
    const clock = setInterval(() => setSeconds((x) => x + 1), 1000);
    return () => { alive.current = false; turn.current?.abort(); hush(); clearInterval(clock); };
  }, []);
  // Money that arrives while they talk.
  useEffect(() => {
    const fresh = list.find((n) => n.urgent && !seen.current.has(n.key));
    list.forEach((n) => seen.current.add(n.key));
    if (!fresh || state === 'thinking') return;
    useApp.setState((x) => ({ told: [...new Set([...x.told, fresh.key])] }));
    tell(fresh); ring(); turn.current?.abort(); hush(); setChips(fresh.chips);
    void (async () => { await speakIt(`${fresh.title}. ${fresh.kind === 'payment' ? t.what_bought : fresh.body}`); if (alive.current && canListen() && !quiet.current.muted) void listen(); else if (alive.current) setState('idle'); })();
  }, [list]);

  const tap = () => { if (state === 'speaking') { hush(); if (canListen()) void listen(); else setState('idle'); } else if (state === 'listening') { turn.current?.abort(); setState('idle'); } else if (state === 'idle') { setTrouble(null); if (canListen()) void listen(); else setTyping(true); } };
  const label = { idle: t.live_tap, listening: t.ms_listening, thinking: t.ms_thinking, speaking: t.live_interrupt }[state];
  const Round = ({ on, label: l, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) => <button type="button" aria-pressed={on} aria-label={l} onClick={onClick} className={cx('press grid h-16 w-16 place-items-center rounded-full border', on ? 'border-transparent bg-ink text-[var(--ground)]' : 'border-edge bg-surface')}>{children}</button>;
  return (
    <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t.live_title} data-testid="live" data-state={state} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
      className="deep fixed inset-0 z-[72] flex flex-col bg-ground pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[calc(env(safe-area-inset-top)+12px)] outline-none">
      <header className="mx-auto flex w-full max-w-[520px] items-center gap-3 px-5">
        <HermesIcon className="h-10 w-10" />
        <div className="min-w-0 flex-1"><p className="wide text-s16 font-bold">{t.hermes}</p><p className="num text-s14 text-dim"><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[var(--rot)] align-middle" />{t.live_now} {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p></div>
        <button type="button" onClick={() => useApp.getState().setLang(lang === 'sw' ? 'en' : 'sw')} className="nm-chip">{lang === 'sw' ? 'Kiswahili' : 'English'}</button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <Suspense fallback={<span className="h-[min(232px,32dvh)]" />}><VoiceOrb state={state} size={Math.min(232, Math.round(window.innerHeight * 0.27))} label={label} onPress={tap}><span className="text-s14 text-dim">{label}</span></VoiceOrb></Suspense>
        <p data-testid="live-words" className={cx('no-bar min-h-0 max-w-[30ch] shrink overflow-y-auto whitespace-pre-line font-medium leading-snug', (trouble ?? words).length > 130 ? 'text-[18px]' : 'text-[22px]', mine && 'text-accent')} aria-live="polite">{trouble ?? words}</p>
      </div>
      {!!chips.length && state !== 'thinking' && <div className="mx-auto flex w-full max-w-[520px] flex-wrap justify-center gap-2 px-5 pb-3">{chips.slice(0, 4).map((c) => <button key={c.label} type="button" className="nm-chip max-w-full" onClick={() => void act(() => press(c))}><span className="truncate">{c.label}</span></button>)}</div>}
      {!!done.length && <ul className="no-bar mx-auto flex w-full max-w-[520px] gap-4 overflow-x-auto px-5 pb-4 text-[15px] text-leaf">{done.map((d, i) => <motion.li key={`${d}-${done.length - i}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex max-w-[260px] shrink-0 items-center gap-1.5"><Check size={16} strokeWidth={2.8} className="shrink-0" /><span className="truncate">{d}</span></motion.li>)}</ul>}
      {typing && (
        <form className="mx-auto mb-4 flex w-full max-w-[520px] gap-2 px-5" onSubmit={(e) => { e.preventDefault(); const x = text.trim(); if (!x) return; setText(''); setMine(true); setWords(x); void act(() => send(x)); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} aria-label={t.ms_placeholder} placeholder={t.ms_placeholder} enterKeyHint="send" className="min-h-[56px] min-w-0 flex-1 rounded-full border border-edge bg-surface px-5 text-s16 placeholder:text-dim" />
          <button type="submit" aria-label={t.send} className="press grid h-14 w-14 shrink-0 place-items-center rounded-full bg-orange text-black"><ArrowUp size={26} strokeWidth={2.6} /></button>
        </form>
      )}
      <footer className="flex justify-center gap-4">
        <Round on={typing} label={t.live_type} onClick={() => setTyping((v) => !v)}><Keyboard size={26} /></Round>
        <button type="button" onClick={end} aria-label={t.live_end} className="press grid h-16 w-24 place-items-center rounded-full bg-[#D93A2F] text-white"><PhoneOff size={26} /></button>
        <Round on={muted} label={muted ? t.live_unmute : t.live_mute} onClick={() => { const m = !muted; setMuted(m); quiet.current.muted = m; if (m) { turn.current?.abort(); setState('idle'); } else if (canListen()) void listen(); }}>{muted ? <MicOff size={26} /> : <Mic size={26} />}</Round>
      </footer>
    </motion.div>
  );
}
