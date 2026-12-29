// Listening and speaking (section 9.6). Listening: the phone's own speech recognition; inside the Android app the shell
// provides the same `webkitSpeechRecognition` (android/, Voice), because a WebView has none, and it works without a network
// when the language is on the phone. Speaking: the phone's own voice, or the server's Edge voice when there is one.
import type { Lang } from '@fruit/shared';
import { bridge } from './phone';

interface Rec {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void; abort: () => void;
}
const ctor = () => { const w = window as unknown as Record<string, (new () => Rec) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
export const canListen = (): boolean => !!ctor();

/** `done` gets the final words, or '' when nothing was heard. Returns a stop function. */
export function listen(lang: Lang, on: { text: (t: string) => void; done: (t: string) => void; error: (code: string) => void }): () => void {
  const C = ctor();
  if (!C) { on.error('unsupported'); return () => undefined; }
  hush();
  const rec = new C();
  rec.lang = lang === 'sw' ? 'sw-KE' : 'en-KE';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let text = '';
  let over = false;
  const finish = (fn: () => void) => { if (!over) { over = true; fn(); } };
  rec.onresult = (e) => { text = Array.from(e.results).map((r) => r[0]?.transcript ?? '').join(' ').trim(); on.text(text); };
  rec.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') finish(() => on.error(e.error)); };
  rec.onend = () => finish(() => on.done(text));
  try { rec.start(); } catch { finish(() => on.error('start')); }
  return () => { try { rec.stop(); } catch { /* already stopped */ } };
}
/** One turn of a live talk: the words, '' after a silence, or the reason it cannot hear (thrown). */
export const listenOnce = (lang: Lang, heard: (words: string) => void, signal: AbortSignal): Promise<string> => new Promise((resolve, reject) => {
  if (signal.aborted) { resolve(''); return; }
  const stop = listen(lang, { text: heard, done: resolve, error: (code) => reject(new Error(code)) });
  signal.addEventListener('abort', () => { stop(); resolve(''); }, { once: true });
});

let audio: HTMLAudioElement | null = null;
let ended: (() => void) | null = null;
export function hush() {
  audio?.pause();
  audio = null;
  try { bridge()?.hush?.(); window.speechSynthesis?.cancel(); } catch { /* none */ }
  ended?.();
  ended = null;
}
export const spoken = (text: string, lang: Lang) => text.replace(/\.?\n+/g, '. ').replace(/(\d),(?=\d{3})/g, '$1').replace(/KSh\s?(\d+)/g, lang === 'sw' ? 'shilingi $1' : '$1 shillings').replace(/\bM-Pesa\b/g, 'Em-pesa').replace(/\b(\d+) × /g, '$1 ').replace(/\bTM-(\d+)[A-Z]?\b/g, '$1').replace(/\b[A-Z0-9]{10}\b/g, '').replace(/[·"“”*_]/g, ' ').replace(/\s+/g, ' ').replace(/ \./g, '.').trim();
/** Resolves when it has finished, was stopped, or there is no voice. `fetchVoice` asks the server for the Edge voice. */
export async function speak(text: string, lang: Lang, fetchVoice?: (t: string, l: Lang) => Promise<Blob | null>): Promise<void> {
  hush();
  const words = spoken(text, lang).slice(0, 500);
  if (!words) return;
  const native = bridge()?.speak;
  if (native) { try { await native(words, lang === 'sw' ? 'sw-KE' : 'en-KE'); } catch { /* no voice on this phone */ } return; }
  const blob = fetchVoice ? await fetchVoice(words, lang).catch(() => null) : null;
  if (blob) {
    const a = new Audio(URL.createObjectURL(blob));
    audio = a;
    try { await a.play(); await new Promise<void>((r) => { ended = r; a.onended = () => { URL.revokeObjectURL(a.src); r(); }; }); return; } catch { /* the phone blocks sound: fall through */ }
  }
  try {
    const u = new SpeechSynthesisUtterance(words);
    const v = window.speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang));
    // A phone without a Swahili voice would read Swahili with English sounds: better silent than wrong.
    if (!v && lang === 'sw') return;
    if (v) u.voice = v;
    u.lang = lang === 'sw' ? 'sw-KE' : 'en-KE';
    await new Promise<void>((r) => {
      // Some browsers never say they finished: give up after the time the words would take.
      const timer = setTimeout(r, 2500 + words.length * 90);
      ended = () => { clearTimeout(timer); r(); };
      u.onend = u.onerror = ended;
      window.speechSynthesis.speak(u);
    });
  } catch { /* speech is optional */ }
}
