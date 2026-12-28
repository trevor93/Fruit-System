// A sheet or a menu takes the keyboard with it: focus moves in, Tab stays inside, and closing gives it back.
import { useEffect, useRef } from 'react';

const STOPS = 'button:not([disabled]):not([tabindex="-1"]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';
/** For the element with role="dialog"; give it tabIndex -1. A field with autoFocus keeps the focus it took. */
export function useDialogFocus<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  const opener = useRef<Element | null>(null);
  if (!open) opener.current = null;
  else opener.current ??= document.activeElement; // read while drawing, before a field inside can take it
  useEffect(() => {
    const box = ref.current;
    if (!open || !box) return;
    const from = opener.current;
    if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });
    const tab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      e.stopPropagation(); // a sheet over a sheet: only the top one answers
      const all = [...box.querySelectorAll<HTMLElement>(STOPS)].filter((x) => x.getClientRects().length);
      const first = all[0];
      const last = all[all.length - 1];
      if (!first || !last) { e.preventDefault(); return; }
      if (e.shiftKey ? document.activeElement === first || document.activeElement === box : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    box.addEventListener('keydown', tab);
    return () => {
      box.removeEventListener('keydown', tab);
      // Not into a field: that would open the phone's keyboard again.
      if (from instanceof HTMLElement && from.isConnected && !from.matches('input,textarea,select')) from.focus({ preventScroll: true });
    };
  }, [open]);
  return ref;
}
