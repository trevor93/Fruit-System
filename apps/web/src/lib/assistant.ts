// The Fruit Agent on the phone (sections 9.4 and 9.7). What it understands it does at once, with or without a network,
// through the same tools as Hermes; `talkTurn` in @fruit/shared is its brain. Anything else goes to the business's own
// Hermes when the site is live. The chat, the live session and the messages it sends by itself all come through here.
import { runCall, setMessage, talkTurn, waLink, type Chip, type Fx, type Lang, type Nudge, type Said, type TalkCtx, type Turn } from '@fruit/shared';
import { useApp, type Screen } from './store';
import { chatId, type ChatMsg } from './chat';
import { LIVE } from './env';
import { playAlarm } from './phone';
import { savePin } from './pin';
import { speak } from './voice';

const serverVoice = async () => (LIVE ? (await import('./cloud')).speech : undefined);
/** Say it aloud, whatever the switch on the chat says: the live session's own voice. */
export const sayAloud = async (text: string, lang: Lang) => speak(text, lang, await serverVoice());

const ctx = (lang?: Lang): TalkCtx | null => { const s = useApp.getState(); const actor = s.actor(); return actor && { actor, lang: lang ?? s.lang, now: new Date() }; };
const bubble = (s: Said): ChatMsg => ({ id: chatId(), who: 'bot', at: Date.now(), text: s.text, card: s.card, sticker: s.sticker, tool: s.tool, confirm: s.confirm, chips: s.chips, lang: s.lang });

/** What the phone does after a tool ran. */
export function perform(fx: Fx | undefined): void {
  if (!fx) return;
  const s = useApp.getState();
  if (fx.lang) s.setLang(fx.lang);
  if (fx.theme) s.setTheme(fx.theme);
  if (fx.voice !== undefined) useApp.setState({ aloud: fx.voice });
  if (fx.sound) void playAlarm(fx.sound);
  if (fx.pin) { const { staff_id, pin } = fx.pin; void savePin(staff_id, pin); if (LIVE) void import('./cloud').then((m) => m.setStaffPin(staff_id, pin)).then((r) => { if (r.error) s.toast(r.error, 'err'); }); }
  if (fx.wa) { window.open(waLink(fx.wa.to, fx.wa.body), '_blank', 'noopener'); if (fx.wa.id) { const id = fx.wa.id; s.act((d, a) => setMessage(d, a, id, 'sent')); } }
  if (fx.go) { useApp.setState({ live: false }); s.go(fx.go as Screen, fx.intent ?? null); }
  if (fx.live) useApp.setState({ live: true });
  if (fx.lock) setTimeout(() => useApp.getState().signOut(), 900);
}
/** The result of one turn: into the book, into the chat, and onto the phone. */
function take(turn: Turn, me?: ChatMsg): Said[] {
  const s = useApp.getState();
  if (turn.data !== s.data) s.commit(turn.data);
  useApp.setState({ talk: turn.talk });
  s.addChat(...(me ? [me] : []), ...turn.said.map(bubble));
  for (const x of turn.said) perform(x.fx);
  return turn.said;
}
/** In the chat it answers aloud when that is on; the live session speaks for itself. */
const heard = (said: Said[]) => { const s = useApp.getState(); if (s.aloud && s.screen === 'msaidizi' && !s.live && said.length) void sayAloud(said.map((x) => x.text).join(' '), said[0]!.lang); };

/** Said or typed. Returns what it answered. */
export async function send(input: string): Promise<Said[]> {
  const q = input.trim();
  const c = ctx();
  const s = useApp.getState();
  if (!q || !c) return [];
  const me: ChatMsg = { id: chatId(), who: 'me', at: Date.now(), text: q };
  const turn = talkTurn(s.data, q, s.talk, c);
  const lost = turn.said.find((x) => x.unknown && !x.chips?.some((y) => y.call));
  if (!(LIVE && lost && turn.said.length === 1)) { const said = take(turn, me); heard(said); return said; }
  const wait: ChatMsg = { id: chatId(), who: 'bot', at: Date.now(), text: '', waiting: true };
  const before = s.chat;
  s.addChat(me, wait);
  const { askHermes } = await import('./cloud');
  const r = await askHermes(q, before, lost.lang, (text) => useApp.getState().patchChat(wait.id, { text }));
  useApp.getState().patchChat(wait.id, { ...r, waiting: false });
  const said: Said[] = [{ text: r.text, lang: lost.lang }];
  heard(said);
  return said;
}
/** A button under a message, or on the card the agent puts up. */
export async function press(x: Chip, from?: ChatMsg): Promise<Said[]> {
  const s = useApp.getState();
  if (from) s.patchChat(from.id, { settled: true });
  if (x.say) return send(x.say);
  if (x.fx) { perform(x.fx); return []; }
  const c = ctx(from?.lang);
  if (!x.call || !c) return [];
  const said = take(runCall(s.data, x.call, s.talk, c, { confirmed: x.confirmed }), { id: chatId(), who: 'me', at: Date.now(), text: x.label });
  heard(said);
  return said;
}
/** A yes or a no to what it asked first (money above KSh 5,000, prices, voids: section 9.2). */
export const answer = (m: ChatMsg, yes: boolean): Promise<Said[]> => {
  const s = useApp.getState();
  s.patchChat(m.id, { settled: true });
  if (m.confirm) useApp.setState({ talk: { ...s.talk, confirm: m.confirm } });
  return send(m.lang === 'sw' ? (yes ? 'Ndiyo' : 'Hapana') : yes ? 'Yes' : 'No');
};
/** The agent speaks first: the message goes into the chat, and what it asks can be answered with a word. */
export function tell(n: Nudge, text = `${n.title}. ${n.body}`): void {
  const s = useApp.getState();
  s.addChat({ id: chatId(), who: 'bot', at: Date.now(), text, chips: n.chips, lang: s.lang, auto: true });
  if (n.focus || n.next) useApp.setState({ talk: { focus: { ...s.talk.focus, ...n.focus, ...(n.focus?.customer ? { who: 'customer' as const } : {}), at: Date.now() }, next: n.next } });
}
