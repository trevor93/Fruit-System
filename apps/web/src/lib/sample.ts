// The sample book only: an M-Pesa payment that comes in from the till, the way the real one will. Loaded by the demo alone.
import { fits, liveSales, mockCode, receiveMpesa, waitingPayments, type PriceItem } from '@fruit/shared';
import { useApp } from './store';

const PEOPLE = [['Grace Wanjiru', '254700112233'], ['Kevin Mwangi', '254700223344'], ['Amina Yusuf', '254700334455'], ['Peter Otieno', '254700445566'], ['Lucy Chebet', '254700556677']] as const;
export function samplePayment(): void {
  const s = useApp.getState();
  if (!s.userId) return;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
  const recent = new Set(liveSales(s.data.sales).slice(-150).map((x) => x.id));
  const sold = new Set(s.data.sale_lines.filter((l) => recent.has(l.sale_id)).map((l) => l.price_item_id));
  const tiles = s.data.price_items.filter((i) => i.active && sold.has(i.id) && ['heap', 'piece', 'cup', 'juice'].includes(i.kind) && i.price_kes >= 40);
  const tile = pick<PriceItem>(tiles);
  const amount = tile.price_kes * (tile.price_kes < 90 ? 2 : pick([1, 2]));
  // Somebody owes exactly this, or a sale waits for it: then it would match by itself and there is nothing to show.
  if (!fits(s.data, tile, amount) || waitingPayments(s.data).length > 12) return;
  const [payerName, payerPhone] = pick(PEOPLE);
  s.act((d, a) => receiveMpesa(d, { ...a, kind: 'system' }, { code: mockCode(), amount, payerName, payerPhone, txTime: new Date().toISOString(), kind: 'till' }, 'c2b').data);
}
