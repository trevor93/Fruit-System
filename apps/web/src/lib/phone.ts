// The phone under the page. In the Android app (window.naimAndroid, android/) alarms ring on the phone itself with the app
// closed, notifications carry the fruit basket in the status bar, and listening and speaking are the phone's own, so they
// need no network. In a browser the same calls use what the browser has.
import type { PhoneAlarm, SoundId } from '@fruit/shared';

interface FilePart { id: string; name: string; mime: string; action: 'save' | 'share' | 'open'; data: string; first: boolean; last: boolean }
export interface Bridge { setAlarms?: (items: PhoneAlarm[]) => void; update?: (url: string) => void; speak?: (text: string, lang: string) => Promise<void>; hush?: () => void; file?: (part: FilePart) => void }
export const bridge = (): Bridge | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { naimAndroid?: Bridge }).naimAndroid);
export const nativeAlarms = () => typeof bridge()?.setAlarms === 'function';
/** The phone keeps one list; every hand-over replaces it. */
export const handAlarms = (items: PhoneAlarm[]) => { try { bridge()?.setAlarms?.(items); } catch { /* the app is closing */ } };

/** While the care plan is unpaid and the app is locked, nothing notifies or rings (D69); lib/care.ts says when. */
let silent = () => false;
export const silentWhen = (f: () => boolean) => { silent = f; };

export type Notes = 'granted' | 'denied' | 'default' | 'none';
export const notes = (): Notes => (typeof Notification === 'undefined' ? 'none' : Notification.permission);
export const askToNotify = async (): Promise<Notes> => { try { return typeof Notification === 'undefined' ? 'none' : await Notification.requestPermission(); } catch { return notes(); } };
/** A real notification of the phone; tapping it opens `url`. Never throws. */
export async function notify(title: string, body: string, tag: string, url: string, urgent = false): Promise<void> {
  try {
    if (notes() !== 'granted' || silent()) return;
    const options = { body, tag, icon: '/icon-192.png', badge: '/status-96.png', requireInteraction: urgent, data: { url } };
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, options); // the only way Chrome on Android allows
    else new Notification(title, options).onclick = () => { window.focus(); window.location.assign(url); };
  } catch { /* the page shows it anyway */ }
}

let player: HTMLAudioElement | null = null;
export function stopSound() { player?.pause(); player = null; try { navigator.vibrate?.(0); } catch { /* not every phone */ } }
/** Resolves false when the browser blocks sound before the first touch. */
export async function playSound(file: string, loop = false, volume = 1): Promise<boolean> {
  stopSound();
  const a = new Audio(`/sounds/${file}.mp3`);
  a.loop = loop; a.volume = volume; player = a;
  a.onended = () => { if (player === a) player = null; };
  try { await a.play(); if (loop) navigator.vibrate?.([700, 500, 700, 500, 700]); return true; } catch { if (player === a) player = null; return false; }
}
export const playAlarm = (id: SoundId, loop = false) => playSound(`alarm_${id}`, loop);
/** The app's own ring, once: money that came in, a word from the agent. Two within a second are one. */
let rang = 0;
export const ring = () => { const now = Date.now(); if (now - rang < 1000 || silent()) return; rang = now; void playSound('fruit_ring', false, 0.7); };
/** 1.10.0 is newer than 1.9.2. */
export const newer = (a: string, b: string): boolean => { const n = (v: string) => v.split('.').map(Number); const [x, y] = [n(a), n(b)]; for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
