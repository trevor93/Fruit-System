// A page with its own bar along the bottom (Sell's basket, the assistant's composer) lifts the floating buttons
// above it, so nothing is covered.
import { useEffect } from 'react';

/** `alone`: the bar needs the screen to itself, so the buttons leave while it shows. */
export function useBar(px: number, alone = false) {
  useEffect(() => {
    document.documentElement.style.setProperty('--bar', `${px}px`);
    document.documentElement.toggleAttribute('data-alone', alone && px > 0);
    return () => { document.documentElement.style.setProperty('--bar', '0px'); document.documentElement.removeAttribute('data-alone'); };
  }, [px, alone]);
}
