// A page with its own bar along the bottom (Sell's basket, the assistant's composer) lifts the floating buttons
// above it, so nothing is covered.
import { useEffect } from 'react';

export function useBar(px: number) {
  useEffect(() => {
    document.documentElement.style.setProperty('--bar', `${px}px`);
    return () => { document.documentElement.style.setProperty('--bar', '0px'); };
  }, [px]);
}
