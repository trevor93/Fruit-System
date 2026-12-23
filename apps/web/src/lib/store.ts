// The app's state: the records, who is signed in, language, look, screen. Every write is a pure function from
// @fruit/shared; the rows it changed are saved on the phone at once and, on the live site, queued for the server.
import { create } from 'zustand';
import { allowedActions, businessDay, canUser, diff, emptyData, undoLast, WriteError, type Action, type Actor, type FruitData, type Lang, type Staff } from '@fruit/shared';
import type { ChatMsg } from './chat';
import { closeTopOverlay, nav, type NavState } from './backstack';
import { getMeta, loadData, saveOps, setMeta } from './db';
import { LIVE } from './env';

export type Screen =
  | 'leo' | 'uza' | 'stoo' | 'madeni' | 'msaidizi' | 'zaidi' | 'nunua' | 'upotevu' | 'funga' | 'oda' | 'wasambazaji' | 'matumizi' | 'mpesa' | 'ripoti'
  | 'leseni' | 'wateja' | 'wafanyakazi' | 'mipangilio' | 'printables' | 'outbox' | 'arifa';
export type Theme = 'light' | 'dark';
export type SyncState = 'local' | 'synced' | 'syncing' | 'pending' | 'offline';
export interface Toast { id: number; text: string; tone: 'ok' | 'warn' | 'err'; undo?: () => void }

const PREFS = 'fruit:prefs';
const SESSION = 'fruit:user';
export function safe<T>(fn: () => T, fallback: T): T { try { return fn(); } catch { return fallback; } }
const prefs = safe(() => JSON.parse(localStorage.getItem(PREFS) ?? '{}') as { lang?: Lang; theme?: Theme }, {});

interface State {
  /** opening: reading the phone's copy. enrol: this phone has no business yet. ready: the app. */
  phase: 'opening' | 'enrol' | 'ready' | 'error';
  data: FruitData;
  userId: string | null;
  lang: Lang;
  theme: Theme;
  screen: Screen;
  history: Screen[];
  toasts: Toast[];
  now: number;
  /** What a screen should open first ("new" on Orders opens the new-order sheet). */
  intent: string | null;
  chat: ChatMsg[];
  sync: { state: SyncState; waiting: number };
  addChat: (...m: ChatMsg[]) => void;
  patchChat: (id: number, p: Partial<ChatMsg>) => void;
  clearChat: () => void;
  actor: () => Actor | null;
  act: (fn: (d: FruitData, a: Actor) => FruitData, ok?: string, undo?: boolean) => boolean;
  /** Replace the records and save what changed (used by act, the assistant and the first setup). */
  commit: (next: FruitData) => void;
  go: (s: Screen, intent?: string | null) => void;
  back: () => void;
  signIn: (id: string) => void;
  signOut: () => void;
  setLang: (l: Lang) => void;
  setTheme: (t: Theme) => void;
  toast: (text: string, tone?: Toast['tone'], undo?: () => void) => void;
  dismiss: (id: number) => void;
  tick: () => void;
  clearIntent: () => void;
}
export const homeOf = (role?: string): Screen => (role === 'delivery' ? 'oda' : 'leo');
let toastId = 0;
let saving: Promise<unknown> = Promise.resolve();
/** Resolves when everything written so far is on the phone's disk. */
export const settled = () => saving;
let onQueued: () => void = () => undefined;
export const setOnQueued = (fn: () => void) => { onQueued = fn; };

export const useApp = create<State>((set, get) => ({
  phase: 'opening',
  data: emptyData(),
  userId: null,
  lang: prefs.lang ?? 'en',
  theme: prefs.theme ?? 'dark',
  screen: 'leo',
  history: [],
  toasts: [],
  now: Date.now(),
  intent: null,
  chat: [],
  sync: { state: LIVE ? 'syncing' : 'local', waiting: 0 },
  addChat: (...m) => set((s) => ({ chat: [...s.chat, ...m].slice(-80) })),
  patchChat: (id, p) => set((s) => ({ chat: s.chat.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
  clearChat: () => set({ chat: [] }),
  actor: () => {
    const user = get().data.staff.find((x) => x.id === get().userId);
    return user ? { id: user.id, role: user.role, kind: 'staff', permissions: user.permissions } : null;
  },
  commit: (next) => {
    const before = get().data;
    if (next === before) return;
    set({ data: next });
    const ops = diff(before, next, new Date().toISOString());
    const by = get().userId ?? undefined;
    saving = saving.then(() => saveOps(ops, LIVE, by)).then(onQueued).catch(() => get().toast(get().lang === 'sw' ? 'Simu haikuweza kuhifadhi. Futa nafasi kidogo.' : 'This phone could not save. Free some space and try again.', 'err'));
  },
  act: (fn, ok, undo) => {
    const a = get().actor();
    if (!a) return false;
    try {
      get().commit(fn(get().data, a));
      if (ok) get().toast(ok, 'ok', undo ? () => get().act((d, x) => undoLast(d, x).data, get().lang === 'sw' ? 'Imerudishwa' : 'Undone') : undefined);
      return true;
    } catch (e) {
      get().toast(e instanceof WriteError || e instanceof Error ? e.message : String(e), 'err');
      return false;
    }
  },
  go: (screen, intent = null) => {
    const s = get();
    if (s.screen === screen) { set({ intent }); return; }
    set({ screen, intent, history: [...s.history.slice(-15), s.screen] });
    nav.push(screen);
  },
  back: () => {
    if (nav.depth > 0 && !nav.overlayEntry) { safe(() => window.history.back(), undefined); return; }
    set((s) => ({ screen: s.history[s.history.length - 1] ?? 'leo', history: s.history.slice(0, -1), intent: null }));
  },
  signIn: (id) => {
    safe(() => sessionStorage.setItem(SESSION, id), undefined);
    const screen = homeOf(get().data.staff.find((x) => x.id === id)?.role);
    set({ userId: id, screen, history: [], chat: [], intent: null });
    nav.restart(screen);
  },
  signOut: () => {
    safe(() => sessionStorage.removeItem(SESSION), undefined);
    set({ userId: null, screen: 'leo', history: [], chat: [], intent: null });
    nav.restart('leo');
  },
  setLang: (lang) => set({ lang }),
  setTheme: (theme) => set({ theme }),
  toast: (text, tone = 'ok', undo) => {
    const t: Toast = { id: ++toastId, text, tone, undo };
    set((s) => ({ toasts: [...s.toasts.slice(-1), t] }));
    setTimeout(() => get().dismiss(t.id), tone === 'err' || undo ? 5000 : 3200);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
  tick: () => set({ now: Date.now() }),
  clearIntent: () => set({ intent: null }),
}));

/** Read the phone's copy and decide what opens: the app, or joining this phone to a business. */
export async function boot(): Promise<void> {
  try {
    if (__DEMO__) {
      const today = businessDay(new Date());
      if ((await getMeta<string>('demo_day')) !== today) {
        const { makeDemo } = await import('./demo');
        const { wipe } = await import('./db');
        await wipe();
        await makeDemo();
        await setMeta('demo_day', today);
      }
    } else if (await getMeta('demo_day')) {
      // This phone opened the sample book on this address before: none of it may enter the real one.
      await (await import('./db')).wipe();
    }
    const data = await loadData();
    const ready = data.businesses.length > 0 && data.staff.some((s) => s.role === 'owner');
    const saved = safe(() => sessionStorage.getItem(SESSION), null);
    const user = data.staff.find((s) => s.id === saved && s.active);
    const screen = homeOf(user?.role);
    useApp.setState({ data, phase: ready ? 'ready' : 'enrol', userId: user?.id ?? null, screen });
    nav.write(screen, 0, false);
    if (LIVE && ready) void import('./sync').then((m) => m.startSync());
  } catch {
    useApp.setState({ phase: 'error' });
  }
}

useApp.subscribe((s, prev) => {
  if (s.lang !== prev.lang || s.theme !== prev.theme) safe(() => localStorage.setItem(PREFS, JSON.stringify({ lang: s.lang, theme: s.theme })), undefined);
});

// The phone's back (and forward) buttons.
safe(() => {
  if (window.location.pathname.startsWith('/o/')) return;
  window.addEventListener('popstate', (e) => {
    if (nav.ignorePop) { nav.ignorePop = false; return; }
    if (closeTopOverlay()) return; // a sheet or the menu was open: back closes it and the screen stays
    const st = e.state as NavState | null;
    const home = homeOf(useApp.getState().data.staff.find((x) => x.id === useApp.getState().userId)?.role);
    if (st && st.app === 'fruit' && st.sid === nav.sid) {
      nav.depth = st.depth;
      nav.cur = { ...st, overlay: undefined };
      useApp.setState((s) => ({ screen: st.screen as Screen, intent: null, history: s.history.slice(0, -1) }));
    } else {
      useApp.setState({ screen: home, intent: null, history: [] });
      nav.write(home, 0, false);
    }
  });
  // For the browser checks (e2e): open a screen directly.
  (window as unknown as { __go: (s: Screen, i?: string) => void }).__go = (x, i) => useApp.getState().go(x, i ?? null);
}, undefined);

export const useUser = (): Staff | null => useApp((s) => s.data.staff.find((x) => x.id === s.userId) ?? null);
export function useCan() {
  const user = useUser();
  return (action: Action) => !!user && canUser(user, action);
}
export const useActions = (): Action[] => { const u = useUser(); return u ? allowedActions(u) : []; };
/** Today, as the stall counts days (from 04:30). Moves on by itself. */
export const useDay = (): string => useApp((s) => businessDay(s.now, s.data.businesses[0]?.business_day_start ?? '04:30'));
