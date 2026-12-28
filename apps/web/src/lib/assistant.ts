// The assistant on the phone (sections 9.4 and 9.7). What it understands by itself it does at once, with or without a
// network, through the same tools as Hermes. Anything else goes to the business's own Hermes when the site is live.
import { answerTo, greet, parseIntent, runTool, vocabOf, type Lang, type ToolCall } from '@fruit/shared';
import { useApp } from './store';
import { chatId, type ChatMsg } from './chat';
import { LIVE } from './env';
import { speak } from './voice';

const L = (lang: Lang, en: string, sw: string) => (lang === 'sw' ? sw : en);
const bot = (m: Partial<ChatMsg> & { text: string }): ChatMsg => ({ id: chatId(), who: 'bot', ...m });
let speaking = false;
export const setSpeaking = (on: boolean) => { speaking = on; };
const voice = async (text: string, lang: Lang) => { if (speaking) await speak(text, lang, LIVE ? (await import('./cloud')).speech : undefined); };

function run(call: ToolCall, lang: Lang, confirmed: boolean): ChatMsg {
  const s = useApp.getState();
  const a = s.actor();
  if (!a) return bot({ text: '' });
  const r = runTool(s.data, call.tool, call.args, { actor: { ...a, kind: 'assistant' }, lang, now: new Date(), confirmed });
  if (r.ok && r.data !== s.data) s.commit(r.data);
  void voice(r.text, lang);
  return bot({ text: r.text, card: r.card, sticker: r.sticker, tool: r.ok ? call.tool : undefined, confirm: r.confirm ? call : undefined, next: r.next, lang, go: r.card?.go });
}
const YES = /^(yes|yeah|yep|ok|okay|sure|do it|yes,? (please|do it|record it)|ndiyo|ndio|naam|eeh|sawa|haya|fanya|ndiyo,? fanya)$/i;
const NO = /^(no|nope|no,? thanks|cancel|do not|don'?t|stop|hapana|la|acha|usifanye|ghairi)$/i;

export async function send(input: string): Promise<void> {
  const q = input.trim();
  const s = useApp.getState();
  if (!q || !s.actor()) return;
  const me: ChatMsg = { id: chatId(), who: 'me', text: q };
  // What it asked last can be answered in words: a yes or a no, or the amount alone.
  const asked = s.chat[s.chat.length - 1];
  const word = q.replace(/[.!\s]+$/, '');
  if (asked?.confirm && !asked.settled && (YES.test(word) || NO.test(word))) { s.addChat(me); answer(asked, YES.test(word)); return; }
  const amount = asked?.next && answerTo(asked.next, q, vocabOf(s.data));
  if (amount) { s.addChat(me, run(amount, asked.lang ?? s.lang, false)); return; }
  const p = parseIntent(q, { now: new Date(), vocab: vocabOf(s.data), hours: s.data.businesses[0]?.opening_hours, suppliers: s.data.suppliers.map((x) => x.name) });
  // It answers in the language it was spoken to; one or two bare words keep the app's own language.
  const lang = p.lang === 'sw' ? 'sw' : q.split(/\s+/).length > 2 ? 'en' : s.lang;
  const say = (text: string, x: Partial<ChatMsg> = {}) => { s.addChat(me, bot({ text, ...x })); void voice(text, lang); };
  const t = p.call.tool;
  if (t === 'greeting') { const g = greet(new Date(), lang); return say(g.text, { sticker: g.sticker }); }
  if (t === 'thanks') return say(L(lang, 'Any time.', 'Karibu sana.'), { sticker: 'thank_you' });
  if (t === 'help') return say(L(lang, 'Tell me what happened and I write it down: "Sold three heaps of mango", "Bought two crates of mangoes for 3000", "Six mangoes spoiled". Or ask: "What must sell today?", "Who owes me?", "What should I buy tomorrow?"', 'Niambie kilichotokea nami naandika: "Nimeuza fungu tatu za embe", "Nimenunua kreti mbili za embe kwa elfu tatu", "Embe sita zimeoza". Au uliza: "Nini kiuzwe leo?", "Nani ananidai?", "Kesho ninunue nini?"'));
  if (t === 'start_close') { say(L(lang, 'Let us close the day. Start with the count.', 'Tufunge siku. Tuanze na hesabu.')); s.go('funga'); return; }
  if (t !== 'unknown') { s.addChat(me, run(p.call, lang, false)); return; }
  if (!LIVE) return say(L(lang, 'I did not catch that. Try "Sold two heaps of mango" or "What must sell today?"', 'Sijaelewa. Jaribu "Nimeuza fungu mbili za embe" au "Nini kiuzwe leo?"'));
  const wait = bot({ text: '', waiting: true });
  const before = s.chat;
  s.addChat(me, wait);
  const { askHermes } = await import('./cloud');
  const r = await askHermes(q, before, lang, (text) => useApp.getState().patchChat(wait.id, { text }));
  useApp.getState().patchChat(wait.id, { ...r, waiting: false });
  void voice(r.text, lang);
}
/** A yes or a no to what the assistant asked first (money above KSh 5,000, prices, voids: section 9.2). */
export function answer(m: ChatMsg, yes: boolean) {
  const s = useApp.getState();
  const lang = m.lang ?? s.lang;
  s.patchChat(m.id, { settled: true });
  if (yes && m.confirm) s.addChat(run(m.confirm, lang, true));
  else s.addChat(bot({ text: L(lang, 'All right, nothing was written.', 'Sawa, sijaandika chochote.') }));
}
