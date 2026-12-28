// The phone's back button (the Water System's D22). Every screen change adds a browser history entry, so back returns to the
// screen before instead of closing the app. An open sheet, side panel or quick-actions fan adds one entry too, so
// back closes it first and the screen stays.
import { useEffect, useRef } from 'react';

export interface NavState { app: 'fruit'; sid: number; screen: string; depth: number; overlay?: boolean }

const hist = () => (typeof window === 'undefined' ? null : window.history);
const safe = (fn: () => void) => { try { fn(); } catch { /* history can be unavailable (sandboxed frames) */ } };

export const nav = {
  /** Marks this sign-in, so entries left from an earlier one lead to the start screen. */
  sid: Date.now(),
  depth: 0,
  cur: null as NavState | null,
  /** The newest history entry belongs to an open overlay. */
  overlayEntry: false,
  /** The next popstate is ours (removing an overlay entry), not the person's. */
  ignorePop: false,
  write(screen: string, depth: number, push: boolean) {
    const st: NavState = { app: 'fruit', sid: nav.sid, screen, depth };
    nav.depth = depth;
    nav.cur = st;
    safe(() => (push ? hist()?.pushState(st, '') : hist()?.replaceState(st, '')));
  },
  /** A new screen. Over an overlay's entry it takes that entry's place, so the overlay leaves nothing behind. */
  push(screen: string) {
    if (nav.overlayEntry) { nav.overlayEntry = false; nav.write(screen, nav.depth + 1, false); return; }
    nav.write(screen, nav.depth + 1, true);
  },
  restart(screen: string) {
    nav.sid += 1;
    nav.overlayEntry = false;
    nav.write(screen, 0, false);
  },
};

type Close = () => void;
const open: Array<{ close: { current: Close } }> = [];

export const anyOpen = () => open.length > 0;

function pushOverlayEntry() {
  if (nav.overlayEntry || !nav.cur) return;
  nav.overlayEntry = true;
  safe(() => hist()?.pushState({ ...nav.cur, overlay: true }, ''));
}

/** The phone's back button was pressed: close the newest overlay. False when none is open. */
export function closeTopOverlay(): boolean {
  const top = open[open.length - 1];
  if (!top) return false;
  nav.overlayEntry = false; // the browser has already left the overlay's entry
  top.close.current();
  if (open.length > 1) pushOverlayEntry();
  return true;
}

/** While `isOpen`, the phone's back button calls `onClose` instead of leaving the screen. */
export function useBackClose(isOpen: boolean, onClose: Close) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!isOpen) return;
    const entry = { close: ref };
    open.push(entry);
    pushOverlayEntry();
    return () => {
      const i = open.indexOf(entry);
      if (i >= 0) open.splice(i, 1);
      // Closed on screen (×, a tap outside, a choice): remove the entry it added.
      if (!open.length && nav.overlayEntry) {
        nav.overlayEntry = false;
        nav.ignorePop = true;
        safe(() => hist()?.back());
      }
    };
  }, [isOpen]);
}
