// The care plan inside the app: the payment that is due with its pay button, the notice after a missed one, and the locked
// screen (naim-care.js, shared by every client app; NAIM COMMAND switches it on, and until then it shows nothing).
// NAIM COMMAND → Client apps can switch the care plan off by hand too: the red "Payment past due" with its M-Pesa button (DECISIONS D58).
import { useSyncExternalStore } from 'react';
import { naimCare } from './naim-care.js';
import { exportAll } from '@fruit/shared';
import { DEMO } from './env';
import { saveFile } from './file';
import { silentWhen } from './phone';
import { useApp } from './store';

export const care = naimCare({
  name: () => useApp.getState().data.businesses[0]?.name ?? 'Fruit System', mark: '/icon-192.png', agent: 'Fruit Agent', lang: () => useApp.getState().lang,
  look: { bg: 'var(--ground)', card: 'var(--surface)', line: 'var(--line)', ink: 'var(--ink)', dim: 'var(--ink-dim)', go: '#FF7A00', on: '#000000', warn: 'var(--ripe)', radius: '16px', head: 'var(--font-display)' },
  // No payment comes by itself on the sample book: its PINs are public, and the pay button rings the client's real phone. The founder's own switch does show.
  bills: !DEMO,
  // the owner's records stay theirs, locked or not
  records: () => { const { data } = useApp.getState(); for (const x of exportAll(data)) void saveFile(`${data.businesses[0]?.slug ?? 'fruit'}-${x.name}`, x.csv); },
});
silentWhen(care.locked);
/** May the Fruit Agent answer? Not while the care plan is unpaid. */
export const useAgentOn = () => useSyncExternalStore(care.subscribe, care.agent);
/** The care plan is unpaid and the whole app is locked: nothing of it rings or notifies until it is paid (D69). */
export const useLocked = () => useSyncExternalStore(care.subscribe, care.locked);
