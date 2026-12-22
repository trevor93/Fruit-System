// Listening and speaking (section 9.6). Listening: the phone's own speech recognition; inside the Android app the shell
// provides the same `webkitSpeechRecognition` (android/), because a WebView has none. Tap once, speak, and it sends
// itself when you stop. Speaking: the Edge voice from the server when there is one, otherwise the phone's own voice.
import type { Lang } from '@fruit/shared';

interface Rec {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void; abort: () => void;
}
const ctor = () => { const w = window as unknown as Record<string, (new () => Rec) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
export const canListen = (): boolean => !!ctor();

/** `onDone` gets the final words, or '' when nothing was heard. Returns a stop function. */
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

let audio: HTMLAudioElement | null = null;
export function hush() {
  audio?.pause();
  audio = null;
  try { window.speechSynthesis?.cancel(); } catch { /* none */ }
}
const spoken = (text: string, lang: Lang) => text.replace(/KSh\s?/g, lang === 'sw' ? 'shilingi ' : 'shillings ').replace(/(\d),(?=\d{3})/g, '$1');
/** `fetchVoice` asks the server for the Edge voice; null when there is none. */
export async function speak(text: string, lang: Lang, fetchVoice?: (t: string, l: Lang) => Promise<Blob | null>) {
  hush();
  const words = spoken(text, lang).slice(0, 400);
  const blob = fetchVoice ? await fetchVoice(words, lang).catch(() => null) : null;
  if (blob) {
    audio = new Audio(URL.createObjectURL(blob));
    audio.onended = () => { if (audio) URL.revokeObjectURL(audio.src); };
    try { await audio.play(); return; } catch { /* the phone blocks sound: fall through */ }
  }
  try {
    const u = new SpeechSynthesisUtterance(words);
    const v = window.speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(lang));
    // A phone without a Swahili voice would read Swahili with English sounds: better silent than wrong.
    if (!v && lang === 'sw') return;
    if (v) u.voice = v;
    u.lang = lang === 'sw' ? 'sw-KE' : 'en-KE';
    window.speechSynthesis.speak(u);
  } catch { /* speech is optional */ }
}
