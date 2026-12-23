// The care plan inside the app: the payment that is due with its pay button, the notice after a missed one, and the locked
// screen (naim-care.js, shared by every client app; NAIM COMMAND switches it on, and until then it shows nothing).
import { naimCare } from './naim-care.js';
import { exportAll } from '@fruit/shared';
import { saveFile } from './file';
import { useApp } from './store';

export const care = naimCare({
  name: () => useApp.getState().data.businesses[0]?.name ?? 'Fruit System', mark: '/icon-192.png', lang: () => useApp.getState().lang,
  look: { bg: 'var(--ground)', card: 'var(--surface)', line: 'var(--line)', ink: 'var(--ink)', dim: 'var(--ink-dim)', go: '#FF7A00', on: '#000000', warn: 'var(--ripe)', radius: '16px', head: 'var(--font-display)' },
  // the owner's records stay theirs, locked or not
  records: () => { const { data } = useApp.getState(); for (const x of exportAll(data)) void saveFile(`${data.businesses[0]?.slug ?? 'fruit'}-${x.name}`, x.csv); },
});
