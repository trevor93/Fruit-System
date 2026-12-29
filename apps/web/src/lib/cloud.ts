// Talking to the business's server on the live site: joining a phone, PIN sign-in, the assistant, M-Pesa prompts. Plain
// fetch to Supabase and to this site's own functions. Every function says what went wrong in words; none throws.
import type { Lang } from '@fruit/shared';
import { care } from './care';
import type { ChatMsg } from './chat';
import { db, getMeta, setMeta } from './db';
import { SUPABASE_KEY, SUPABASE_URL } from './env';
import { savePin, checkPin, type PinResult } from './pin';
import { useApp } from './store';

interface Session { access: string; refresh: string; exp: number }
interface Reply { ok: boolean; status: number; body: Record<string, unknown> }
const L = (en: string, sw: string) => (useApp.getState().lang === 'sw' ? sw : en);
// while the database is switched off (D56) nothing goes to it: the same as a day without a network
const dbOn = () => care.services().db;
const offline = () => !dbOn() ? L('The database is not available right now.', 'Hifadhidata haipatikani kwa sasa.') : L('No network. Try again when the phone is online.', 'Hakuna mtandao. Jaribu tena simu ikiwa mtandaoni.');

async function call(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Reply> {
  if (!dbOn()) return { ok: false, status: 0, body: {} };
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
    return { ok: r.ok, status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  } catch { return { ok: false, status: 0, body: {} }; }
}
const why = (r: Reply): string => (r.status === 0 ? offline() : String(r.body[useApp.getState().lang === 'sw' ? 'error_sw' : 'error'] ?? r.body.error ?? L('That did not work. Try again.', 'Haikufanikiwa. Jaribu tena.')));

const keep = (staff: string, b: Record<string, unknown>) => setMeta(`session:${staff}`, { access: String(b.access_token), refresh: String(b.refresh_token), exp: Date.now() + Number(b.expires_in ?? 3600) * 1000 } satisfies Session);
const refreshing = new Map<string, Promise<string | null>>();
/** A person's pass to the server, renewed when it is about to end. null: they must type their PIN online once. */
export async function tokenFor(staff: string): Promise<string | null> {
  const s = await getMeta<Session>(`session:${staff}`);
  if (!s) return null;
  if (s.exp - Date.now() > 60_000) return s.access;
  // One renewal at a time: a refresh token works once.
  const p = refreshing.get(staff) ?? (async () => {
    const r = await call(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { refresh_token: s.refresh }, { apikey: SUPABASE_KEY });
    if (r.ok) { await keep(staff, r.body); return String(r.body.access_token); }
    if (r.status >= 400 && r.status < 500 && r.status !== 429) await db.meta.delete(`session:${staff}`);
    return null;
  })().finally(() => refreshing.delete(staff));
  refreshing.set(staff, p);
  return p;
}
const mine = async (): Promise<Record<string, string> | null> => { const id = useApp.getState().userId; const t = id ? await tokenFor(id) : null; return t ? { authorization: `Bearer ${t}` } : null; };
const api = async (path: string, body: unknown): Promise<Reply> => { const h = await mine(); return h ? call(`/api/${path}`, body, h) : { ok: false, status: navigator.onLine ? 401 : 0, body: { error: 'Type your PIN once with the network on.', error_sw: 'Andika PIN yako mara moja ukiwa na mtandao.' } }; };

export async function rpc(staff: string, fn: string, args: unknown): Promise<Reply> {
  const t = await tokenFor(staff);
  if (!t) return { ok: false, status: 401, body: {} };
  return call(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, args, { apikey: SUPABASE_KEY, authorization: `Bearer ${t}`, 'content-profile': 'fruit' });
}

/** This phone joins with a code from Naim (new stall) or from the owner (one more phone). */
export async function enrolDevice(code: string): Promise<{ error?: string; joined?: boolean }> {
  const r = await call('/api/enrol', { code: code.trim().toUpperCase(), label: navigator.userAgent.slice(0, 80) });
  if (!r.ok) return { error: why(r) };
  await setMeta('device', r.body.device);
  if (!r.body.joined) return {};
  const { mergeRows, emptyData } = await import('@fruit/shared');
  const rows = r.body.rows as Array<{ entity: string; payload: { id: string } }>;
  const d = mergeRows(emptyData(), rows);
  await db.rows.bulkPut(rows.map((x) => ({ k: `${x.entity}:${x.payload.id}`, e: x.entity as never, p: x.payload })));
  useApp.setState({ data: d, phase: 'ready' });
  return { joined: true };
}
export async function firstOwner(o: { name: string; phone: string; pin: string }): Promise<{ error?: string; business_id?: string; staff_id?: string }> {
  const r = await call('/api/enrol', { device: await getMeta('device'), owner: o });
  if (!r.ok) return { error: why(r) };
  const staff_id = String(r.body.staff_id);
  await keep(staff_id, r.body);
  return { business_id: String(r.body.business_id), staff_id };
}
/** The PIN is checked on the phone when it is known there, so switching people works without a network. */
export async function signInWithPin(staff: string, pin: string): Promise<PinResult> {
  const local = await checkPin(staff, pin);
  if (local === 'locked') return 'locked';
  if (local === 'ok' && (await getMeta(`session:${staff}`))) return 'ok';
  const r = await call('/api/auth-pin', { device: await getMeta('device'), staff_id: staff, pin });
  if (r.ok) { await savePin(staff, pin); await keep(staff, r.body); return 'ok'; }
  return r.status === 429 ? 'locked' : r.status === 401 ? 'wrong' : local === 'ok' ? 'ok' : local;
}
export async function setStaffPin(staff_id: string, pin: string): Promise<{ error?: string }> {
  const { flush } = await import('./sync');
  await flush(); // the server must know a new person before their PIN
  const r = await api('staff-pin', { staff_id, pin });
  return r.ok ? {} : { error: why(r) };
}
export async function deviceCode(): Promise<{ error?: string; code?: string }> { const r = await api('device-code', {}); return r.ok ? { code: String(r.body.code) } : { error: why(r) }; }
export async function requestStk(i: { phone: string; amount_kes: number; purpose: 'sale' | 'order' | 'debt'; ref_id: string | null }): Promise<{ error?: string }> { const r = await api('stk', i); return r.ok ? {} : { error: why(r) }; }

export async function speech(text: string, lang: Lang): Promise<Blob | null> {
  const h = await mine();
  if (!h) return null;
  try {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ text: text.slice(0, 900), lang }), signal: AbortSignal.timeout(8_000) });
    return r.ok && r.headers.get('content-type')?.startsWith('audio/') ? await r.blob() : null;
  } catch { return null; }
}
/** A question the phone could not answer by itself goes to the business's own Hermes. The words arrive as they come. */
export async function askHermes(q: string, history: ChatMsg[], lang: Lang, onText: (t: string) => void): Promise<Pick<ChatMsg, 'text' | 'sticker'>> {
  const h = await mine();
  if (!h) return { text: L('Type your PIN once with the network on, then ask me again.', 'Andika PIN yako mara moja ukiwa na mtandao, kisha uniulize tena.') };
  const messages = [...history.filter((m) => m.text && !m.waiting).slice(-8).map((m) => ({ role: m.who === 'me' ? 'user' : 'assistant', content: m.text })), { role: 'user', content: q }];
  // Its computer may be asleep: it is woken, and the question is asked again for up to two minutes.
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ messages, lang }) });
      if ([502, 503, 504].includes(r.status) && i < 7) { onText(L('Waking up. One moment.', 'Naamka. Subiri kidogo.')); await new Promise((ok) => setTimeout(ok, 15_000)); continue; }
      if (!r.ok || !r.body) return { text: String(((await r.json().catch(() => ({}))) as { error?: string }).error ?? L('I could not answer. Try again.', 'Sikuweza kujibu. Jaribu tena.')) };
      const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
      let text = '';
      let sticker: string | undefined;
      for (;;) {
        const { done, value } = await read.read();
        buf += value ?? '';
        const lines = buf.split('\n');
        buf = done ? '' : lines.pop() ?? '';
        for (const l of lines) {
          if (!l.startsWith('data:') || l.includes('[DONE]')) continue;
          const x = JSON.parse(l.slice(5)) as { delta?: string; sticker?: string };
          if (x.sticker) sticker = x.sticker;
          if (x.delta) { text += x.delta; onText(text); }
        }
        if (done) break;
      }
      void import('./sync').then((m) => m.pullNow()); // it may have written something
      return { text: text || L('Done.', 'Tayari.'), sticker: sticker as ChatMsg['sticker'] };
    } catch { return { text: navigator.onLine ? L('The connection broke. Ask me again.', 'Mtandao umekatika. Niulize tena.') : offline() }; }
  }
  return { text: L('My computer is still starting. Ask me again in a minute.', 'Kompyuta yangu bado inawaka. Niulize tena baada ya dakika moja.') };
}
