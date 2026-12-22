// PINs on this phone (section 12.3). Each person's PIN is kept only as a PBKDF2 hash on this phone, so people can
// switch without a network. The trade-off: a 4-digit PIN can be guessed by someone who copies the phone's storage, so
// this protects a shared phone at the stall, not a stolen one. The server keeps its own scrypt hash and its own lock.
import { getMeta, setMeta } from './db';

interface Stored { salt: string; hash: string; fails: number; until: number }
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function derive(pin: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 210_000 }, key, 256));
}
export const LOCK_AFTER = 5;
export const LOCK_MS = 15 * 60_000;
export const validPin = (pin: string) => /^\d{4}$/.test(pin);
export async function savePin(staffId: string, pin: string): Promise<void> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  await setMeta(`pin:${staffId}`, { salt, hash: await derive(pin, salt), fails: 0, until: 0 } satisfies Stored);
}
export const hasPin = async (staffId: string): Promise<boolean> => !!(await getMeta<Stored>(`pin:${staffId}`));
export type PinResult = 'ok' | 'wrong' | 'locked' | 'none';
export async function checkPin(staffId: string, pin: string, now = Date.now()): Promise<PinResult> {
  const s = await getMeta<Stored>(`pin:${staffId}`);
  if (!s) return 'none';
  if (s.until > now) return 'locked';
  if ((await derive(pin, s.salt)) === s.hash) { await setMeta(`pin:${staffId}`, { ...s, fails: 0, until: 0 }); return 'ok'; }
  const fails = s.fails + 1;
  await setMeta(`pin:${staffId}`, { ...s, fails: fails >= LOCK_AFTER ? 0 : fails, until: fails >= LOCK_AFTER ? now + LOCK_MS : 0 });
  return fails >= LOCK_AFTER ? 'locked' : 'wrong';
}
