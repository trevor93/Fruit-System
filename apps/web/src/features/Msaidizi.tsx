// The Fruit Agent (section 9, D37): talk or type, and it does it. It opens from the raised button in the middle of the
// bottom bar (D57). "Talk live" is a hands-free session (Live.tsx); what it was asked to keep in mind can be read and
// forgotten here; what waits for a word has its buttons under the message.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, AudioLines, Brain, Mic, RotateCcw, Square, Trash2, Volume2, VolumeX } from 'lucide-react';
import { brief, forgetMemory, hourOf, memoriesFor } from '@fruit/shared';
import { useApp, useUser } from '@/lib/store';
import { dayText, useT } from '@/i18n';
import { answer, press, send } from '@/lib/assistant';
import { chatId } from '@/lib/chat';
import { canListen, hush, listen } from '@/lib/voice';
import { haptic } from '@/lib/feedback';
import { useBar } from '@/lib/bar';
import { care, useAgentOn } from '@/lib/care';
import { LIVE } from '@/lib/env';
import { Sticker } from '@/brand/stickers';
import { ChatCard } from '@/components/ChatCard';
import { Btn, Empty, List, Page, Row, Sheet, cx } from '@/components/ui';

const VoiceOrb = lazy(async () => ({ default: (await import('@/naim/show.js')).VoiceOrb }));
const EXAMPLES = {
  owner: { en: ['What should I do now?', 'Sold three heaps of mango cash', 'Remind me to buy ice every Monday at 5', 'Who are my best customers?', 'Do not let Asha sell on credit', 'What should I buy tomorrow?'], sw: ['Nifanye nini sasa?', 'Nimeuza fungu tatu za embe cash', 'Nikumbushe kununua barafu kila jumatatu saa kumi na moja asubuhi', 'Wateja wangu bora ni nani?', 'Asha asiuze kwa deni', 'Kesho ninunue nini?'] },
  seller: { en: ['Sold three heaps of mango cash', 'What must sell today?', 'Six mangoes spoiled', 'Remind me to sweep the stall at 6pm'], sw: ['Nimeuza fungu tatu za embe cash', 'Nini kiuzwe leo?', 'Embe sita zimeoza', 'Nikumbushe kufagia saa kumi na mbili jioni'] },
  delivery: { en: ['My orders today', 'What do I have tomorrow?'], sw: ['Oda zangu za leo', 'Nina nini kesho?'] },
};

const LONG = 3 * 3600_000;
/** The first words after a while: the brief for this time of day for the owner, a short hello for the others. */
function useOpening() {
  const user = useUser();
  const t = useT();
  const ready = useApp((s) => s.recalled === s.userId);
  const empty = useApp((s) => s.chat.length === 0);
  useEffect(() => {
    if (!ready || !user) return;
    // The agent may be about to speak by itself (AgentRunner): one greeting is enough.
    const x = setTimeout(() => {
    const s = useApp.getState();
    if (Date.now() - (s.chat[s.chat.length - 1]?.at ?? 0) < LONG) return;
    const h = hourOf(new Date().toISOString());
    const b = user.role === 'owner' && s.data.sales.length ? brief(s.data, h < 11 ? 'dawn' : h < 17 ? 'midday' : 'evening', new Date(), s.lang) : null;
    s.addChat({ id: chatId(), who: 'bot', at: Date.now(), auto: true, lang: s.lang, text: b ? b.join('\n') : t.ms_hello(user.name.split(' ')[0] ?? '') });
    }, 1100);
    return () => clearTimeout(x);
  }, [ready, empty, user?.id]);
}

function Messages() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const chat = useApp((s) => s.chat);
  const user = useUser();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat]);
  const day = (at?: number) => (at ? dayText(lang, new Date(at + 3 * 3600_000).toISOString().slice(0, 10), { weekday: 'long', day: 'numeric', month: 'short' }) : '');
  // Only the newest question keeps its buttons in full; older ones that were answered lose them.
  const last = chat.length - 1;
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {chat.map((m, i) => (
        <div key={m.id} className="contents">
          {day(m.at) !== day(chat[i - 1]?.at) && i > 0 && <p className="mt-2 text-center text-s14 text-dim">{day(m.at)}</p>}
          <div className={cx('fade-in flex min-w-0 flex-col', m.who === 'me' ? 'items-end' : 'items-start')} data-testid={`msg-${m.who}`}>
            {(m.text || m.waiting) && <p className={cx('max-w-[88%] whitespace-pre-line break-words px-4 py-3 text-s16', m.who === 'me' ? 'rounded-panel rounded-br-md bg-orange font-semibold text-black' : 'rounded-panel rounded-bl-md border border-line bg-surface')}>{m.text || <span className="text-dim">{t.ms_thinking}</span>}</p>}
            {m.card && <ChatCard card={m.card} />}
            {m.sticker && <Sticker id={m.sticker} lang={lang} />}
            {!m.settled && (m.confirm || (!!m.chips?.length && i > last - 6)) && (
              <div className="mt-2 flex max-w-full flex-wrap gap-2">
                {m.confirm && <><Btn onClick={() => void answer(m, true)}>{t.yes_do_it}</Btn><Btn tone="plain" onClick={() => void answer(m, false)}>{t.no}</Btn></>}
                {m.chips?.map((c) => <button key={c.label} onClick={() => { haptic(); void press(c, m); }} className="press min-h-[48px] max-w-full rounded-full border-2 border-orange px-4 text-left text-[15px] font-bold">{c.label}</button>)}
              </div>
            )}
          </div>
        </div>
      ))}
      {chat.length < 3 && user && (
        <div className="mt-2 flex flex-wrap gap-2" aria-label={t.ms_try} role="group">
          {EXAMPLES[user.role][lang].map((e) => <button key={e} onClick={() => void send(e)} className="nm-chip max-w-full text-left text-[15px]">{e}</button>)}
        </div>
      )}
      <div ref={end} className="h-px scroll-mb-40" />
    </div>
  );
}

function Composer({ start }: { start?: boolean }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const toast = useApp((s) => s.toast);
  const [text, setText] = useState('');
  const [hearing, setHearing] = useState(false);
  const stop = useRef<() => void>(() => undefined);
  const talk = () => {
    if (hearing) { stop.current(); return; }
    if (!canListen()) { toast(t.ms_no_speech, 'warn'); return; }
    haptic();
    setHearing(true);
    stop.current = listen(lang, {
      text: setText,
      done: (x) => { setHearing(false); setText(''); if (x) void send(x); else toast(t.ms_not_heard, 'warn'); },
      error: (e) => { setHearing(false); setText(''); toast(/not-allowed|service/.test(e) ? t.ms_mic_blocked : e === 'network' ? t.ms_mic_network : t.ms_not_heard, 'err'); },
    });
  };
  useEffect(() => { if (start) talk(); }, [start]);
  useEffect(() => () => stop.current(), []);
  return (
    <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const x = text; setText(''); void send(x); }}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={hearing ? t.ms_listening : t.ms_placeholder} aria-label={t.ms_placeholder} enterKeyHint="send" readOnly={hearing}
        className="min-h-[56px] min-w-0 flex-1 rounded-full border border-edge bg-surface px-5 text-s16 placeholder:text-dim" />
      {text.trim() && !hearing ? <button type="submit" aria-label={t.send} className="press grid h-14 w-14 shrink-0 place-items-center rounded-full bg-orange text-black"><ArrowUp size={26} strokeWidth={2.6} /></button>
        : <button type="button" onClick={talk} aria-pressed={hearing} aria-label={hearing ? t.ms_stop : t.ms_talk} className={cx('press grid h-14 w-14 shrink-0 place-items-center rounded-full', hearing ? 'listening bg-[#FF7468] text-black' : 'bg-orange text-black')}>{hearing ? <Square size={20} fill="currentColor" /> : <Mic size={26} />}</button>}
      {/* While it listens the whole screen is the ear: the words appear under it as they are heard. */}
      {hearing && createPortal(
        <div className="deep fade-in fixed inset-0 z-[75] grid place-items-center bg-ground px-6" role="dialog" aria-modal="true" aria-label={t.ms_listening}>
          <Suspense fallback={null}><VoiceOrb state="listening" size={232} label={t.ms_stop} onPress={() => stop.current()}><span className="wide block max-w-[18ch] text-s28 font-bold leading-tight">{text || t.ms_listening}</span></VoiceOrb></Suspense>
        </div>, document.body)}
    </form>
  );
}
/** What it was asked to keep in mind: read it, or let it go. */
function Mind({ onClose }: { onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const user = useUser()!;
  const list = memoriesFor(data, { id: user.id, role: user.role }).slice().reverse();
  return (
    <Sheet open onClose={onClose} title={t.mind}>
      <p className="mb-4 text-s16 text-dim">{t.mind_sub}</p>
      {list.length ? <List>{list.map((m) => <div key={m.id} className="flex items-center gap-2"><Row title={m.text} sub={dayText(lang, m.created_at.slice(0, 10))} /><button aria-label={`${t.mind_forget}: ${m.text}`} onClick={() => act((d, a) => forgetMemory(d, a, m.id), t.mind_gone, true)} className="press grid h-12 w-12 shrink-0 place-items-center text-dim"><Trash2 size={20} /></button></div>)}</List> : <Empty text={t.mind_empty} icon={<Brain size={22} />} />}
    </Sheet>
  );
}
/** Switched off by Naim (D56): why, in place of the conversation. */
const Off = () => <div ref={care.paused} />;

export function Msaidizi() {
  const t = useT();
  return useAgentOn() ? <Conversation /> : <Page title={t.hermes}><Off /></Page>;
}

function Conversation() {
  const t = useT();
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const clearChat = useApp((s) => s.clearChat);
  const aloud = useApp((s) => s.aloud);
  const [start, setStart] = useState(false);
  const [mind, setMind] = useState(false);
  useOpening();
  useBar(102);
  useEffect(() => { if (!aloud) hush(); }, [aloud]);
  useEffect(() => () => { if (!useApp.getState().live) hush(); }, []);
  useEffect(() => { if (intent === 'voice') { setStart(true); clearIntent(); } }, [intent]);
  return (
    <Page title={t.hermes} sub={LIVE ? undefined : t.ms_offline} right={
      <div className="flex shrink-0">
        <button onClick={() => setMind(true)} aria-label={t.mind} className="press grid h-12 w-11 place-items-center max-[339px]:w-9 text-dim"><Brain size={22} /></button>
        <button onClick={() => useApp.setState({ aloud: !aloud })} aria-pressed={aloud} aria-label={t.voice_replies} className="press grid h-12 w-11 place-items-center max-[339px]:w-9">{aloud ? <Volume2 size={22} className="text-accent" /> : <VolumeX size={22} className="text-dim" />}</button>
        <button onClick={clearChat} aria-label={t.new_chat} className="press grid h-12 w-11 place-items-center max-[339px]:w-9 text-dim"><RotateCcw size={20} /></button>
      </div>}>
      <button onClick={() => useApp.setState({ live: true })} className="deep press mb-5 flex w-full items-center gap-4 overflow-hidden rounded-panel border border-line bg-surface p-4 text-left shadow-2 lamp-top">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-orange text-black"><AudioLines size={28} strokeWidth={2.4} /></span>
        <span className="min-w-0"><span className="wide block text-s20 font-bold leading-tight">{t.live_start}</span><span className="block text-s14 text-dim">{t.live_sub}</span></span>
      </button>
      <Messages />
      <div className="above-tabs no-print fixed inset-x-0 z-30 border-t border-line bg-ground px-3 pb-3 pt-3"><div className="mx-auto max-w-[520px] pr-[64px]"><Composer start={start} /></div></div>
      {mind && <Mind onClose={() => setMind(false)} />}
    </Page>
  );
}
