// The assistant (section 9), shown as the Fruit Agent (D37): talk or type, and it writes it down. The same conversation
// shows on this page and in the floating button's sheet.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, Mic, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import { brief, hourOf } from '@fruit/shared';
import { useApp, useUser } from '@/lib/store';
import { useT } from '@/i18n';
import { answer, send, setSpeaking } from '@/lib/assistant';
import { canListen, hush, listen } from '@/lib/voice';
import { haptic } from '@/lib/feedback';
import { useBar } from '@/lib/bar';
import { care, useAgentOn } from '@/lib/care';
import { LIVE } from '@/lib/env';
import { Sticker } from '@/brand/stickers';
import { ChatCard } from '@/components/ChatCard';
import { Btn, Page, cx } from '@/components/ui';

const VoiceOrb = lazy(async () => ({ default: (await import('@/naim/show.js')).VoiceOrb }));
const EXAMPLES = {
  owner: { en: ['Sold three heaps of mango cash', 'What must sell today?', 'What should I buy tomorrow?', 'Who owes me more than 500?', 'Which fruit makes the most profit this week?'], sw: ['Nimeuza fungu tatu za embe cash', 'Nini kiuzwe leo?', 'Kesho ninunue nini?', 'Nani ananidai zaidi ya mia tano?', 'Tunda gani linaleta faida zaidi wiki hii?'] },
  seller: { en: ['Sold three heaps of mango cash', 'What must sell today?', 'Six mangoes spoiled'], sw: ['Nimeuza fungu tatu za embe cash', 'Nini kiuzwe leo?', 'Embe sita zimeoza'] },
  delivery: { en: ['My orders today'], sw: ['Oda zangu za leo'] },
};

const HELLO = -1;
/** The first words: the brief for this time of day for the owner, a short hello for the others. */
function useOpening() {
  const user = useUser();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const empty = useApp((s) => s.chat.length === 0);
  useEffect(() => {
    const s = useApp.getState();
    // Nothing said yet: the hello follows the language.
    const alone = s.chat.length === 1 && s.chat[0]?.id === HELLO;
    if (!(empty || alone) || !user) return;
    const h = hourOf(new Date().toISOString());
    const b = user.role === 'owner' && s.data.sales.length ? brief(s.data, h < 11 ? 'dawn' : h < 17 ? 'midday' : 'evening', new Date(), s.lang) : null;
    const text = b ? b.join('\n') : t.ms_hello(user.name.split(' ')[0] ?? '');
    if (alone) s.patchChat(HELLO, { text }); else s.addChat({ id: HELLO, who: 'bot', text });
  }, [empty, user?.id, lang]);
}

function Messages() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const chat = useApp((s) => s.chat);
  const user = useUser();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat]);
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {chat.map((m) => (
        <div key={m.id} className={cx('fade-in flex min-w-0 flex-col', m.who === 'me' ? 'items-end' : 'items-start')} data-testid={`msg-${m.who}`}>
          {(m.text || m.waiting) && <p className={cx('max-w-[88%] whitespace-pre-line break-words px-4 py-3 text-s16', m.who === 'me' ? 'rounded-panel rounded-br-md bg-orange font-semibold text-black' : 'rounded-panel rounded-bl-md border border-line bg-surface')}>{m.text || <span className="text-dim">{t.ms_thinking}</span>}</p>}
          {m.card && <ChatCard card={m.card} />}
          {m.sticker && <Sticker id={m.sticker} lang={lang} />}
          {m.confirm && !m.settled && <div className="mt-2 flex gap-2"><Btn onClick={() => answer(m, true)}>{t.yes_do_it}</Btn><Btn tone="plain" onClick={() => answer(m, false)}>{t.no}</Btn></div>}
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
/** Switched off by Naim (D56): why, in place of the conversation. */
const Off = () => <div ref={care.paused} />;

/** The conversation inside the floating button's sheet. */
export const ChatPanel = () => (useAgentOn() ? <SheetTalk /> : <Off />);
function SheetTalk() {
  useOpening();
  return <div className="flex flex-col gap-3"><div className="max-h-[52dvh] min-h-[30dvh] overflow-y-auto"><Messages /></div><Composer /></div>;
}

export function Msaidizi() {
  const t = useT();
  return useAgentOn() ? <Conversation /> : <Page title={t.hermes}><Off /></Page>;
}

function Conversation() {
  const t = useT();
  const intent = useApp((s) => s.intent);
  const clearIntent = useApp((s) => s.clearIntent);
  const clearChat = useApp((s) => s.clearChat);
  const on = useApp((s) => s.data.businesses[0]?.settings.voice ?? true);
  const [aloud, setAloud] = useState(on);
  const [start, setStart] = useState(false);
  useOpening();
  useBar(82);
  useEffect(() => { setSpeaking(aloud); return () => { setSpeaking(false); hush(); }; }, [aloud]);
  useEffect(() => { if (intent === 'voice') { setStart(true); clearIntent(); } }, [intent]);
  return (
    <Page title={t.hermes} sub={LIVE ? undefined : t.ms_offline} right={
      <div className="flex gap-1">
        <button onClick={() => setAloud(!aloud)} aria-pressed={aloud} aria-label={t.voice_replies} className="press grid h-12 w-12 place-items-center">{aloud ? <Volume2 size={22} className="text-accent" /> : <VolumeX size={22} className="text-dim" />}</button>
        <button onClick={clearChat} aria-label={t.new_chat} className="press grid h-12 w-12 place-items-center text-dim"><RotateCcw size={20} /></button>
      </div>}>
      <Messages />
      <div className="above-tabs no-print fixed inset-x-0 z-30 border-t border-line bg-ground px-3 pb-3 pt-3"><div className="mx-auto max-w-[520px] pr-[64px]"><Composer start={start} /></div></div>
    </Page>
  );
}
