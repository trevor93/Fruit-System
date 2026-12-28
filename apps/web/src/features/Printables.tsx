// Printables (section 8): the price board with the order QR, crate stickers, cup labels, and a 58 mm receipt.
import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { kes, lineText, liveSales, num, onHand, orderMap, priceList, received, split, units, ymd, type Business } from '@fruit/shared';
import { useApp } from '@/lib/store';
import { dayText, momentText, pick, useBiz, useT } from '@/i18n';
import { FruitArt, artKey } from '@/brand/fruits';
import { Wordmark } from '@/brand/Logo';
import { MpesaFull } from '@/components/ServiceIcons';
import { Btn, Empty, Page, Segmented } from '@/components/ui';
import { kindLabel } from './Onboarding';

export const payTo = (b: Business): string => (b.mpesa_mode === 'till' ? b.till_number && `Till ${b.till_number}` : b.mpesa_mode === 'paybill' ? b.paybill && `Paybill ${b.paybill}` : b.mpesa_mode === 'pochi' ? b.pochi_phone && `Pochi ${b.pochi_phone}` : '');
export function Printables() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const b = useBiz();
  const [what, setWhat] = useState<'board' | 'crates' | 'cups' | 'receipt'>('board');
  const [qr, setQr] = useState('');
  const url = `${window.location.origin}/o/${b.slug}`;
  useEffect(() => { let live = true; void import('qrcode').then((q) => q.toDataURL(url, { margin: 1, width: 360 })).then((u) => live && setQr(u)).catch(() => undefined); return () => { live = false; }; }, [url]);
  const items = priceList(data);
  const prod = (id: string | null) => data.products.find((p) => p.id === id);
  const last = liveSales(data.sales).slice(-1)[0];
  const paid = last && split(last, orderMap(data));
  const lines = data.sale_lines.filter((l) => l.sale_id === last?.id);
  const crates = data.batches.filter((x) => prod(x.product_id)?.kind === 'fruit' && onHand(data, x) > 0).slice(-12);
  const cups = items.filter((i) => i.kind === 'cup' || i.kind === 'juice');
  const paper = 'mx-auto mt-4 w-full bg-white text-black print:mt-0';
  return (
    <Page title={t.printables} back>
      <Segmented className="no-print" label={t.printables} value={what} onChange={setWhat} options={[{ value: 'board', label: t.price_board }, { value: 'crates', label: t.crates }, { value: 'cups', label: t.cups }, { value: 'receipt', label: t.receipt }]} />
      {what === 'board' && (
        <div className={`${paper} max-w-[440px] overflow-hidden rounded-b-panel px-5 pb-5`}>
          <div className="deep -mx-5 flex items-center justify-between gap-3 bg-ground p-4 [print-color-adjust:exact]"><Wordmark name={b.name} brand={b.brand_key} size={30} />{qr && <img src={qr} alt="QR" className="h-20 w-20 shrink-0 rounded-lg bg-white" />}</div>
          <table className="mt-3 w-full text-left"><tbody>{items.map((i) => { const p = prod(i.product_id); return <tr key={i.id} className="border-t border-black/20"><td className="w-10 py-1.5"><FruitArt k={artKey(p ?? { key: null, kind: 'other' }, i.kind)} photo={p?.photo} size={32} /></td><td className="py-1.5 text-[17px] font-bold leading-tight">{p ? pick(lang, p) : i.label}<span className="block text-[13px] font-medium">{kindLabel(t, i.kind, i.qty)}</span></td><td className="narrow whitespace-nowrap py-1.5 text-right text-[26px] font-extrabold">{kes(i.price_kes)}</td></tr>; })}</tbody></table>
          <div className="mt-3 flex items-center justify-between gap-3 border-t-4 border-[#FF7A00] pt-3 text-[15px] font-bold"><span>{payTo(b) && <><MpesaFull className="mb-1 h-6 w-auto" /><br />{payTo(b)}</>}</span><span className="text-right">{b.opening_hours.open}–{b.opening_hours.close}<br />{t.scan_to_order}</span></div>
        </div>
      )}
      {what === 'crates' && (crates.length ? <div className={`${paper} grid max-w-[440px] grid-cols-2 gap-2 p-2`}>{crates.map((x) => <div key={x.id} className="break-inside-avoid border-2 border-black p-3"><p className="text-[20px] font-extrabold leading-tight">{pick(lang, prod(x.product_id))}</p>{x.grade && <p className="narrow text-[28px] font-extrabold leading-none">{x.grade}</p>}<p className="text-[13px]">{t.arrived_on(dayText(lang, ymd(x.received_at)))}</p><p className="text-[13px]">{units(received(data, x), prod(x.product_id)?.stock_unit ?? 'piece')}</p></div>)}</div> : <div className="mt-4"><Empty text={t.no_crates} /></div>)}
      {what === 'cups' && (cups.length ? <div className={`${paper} grid max-w-[440px] grid-cols-2 gap-2 p-2`}>{cups.flatMap((i) => Array.from({ length: Math.ceil(12 / cups.length) }, (_, k) => <div key={i.id + k} className="break-inside-avoid border border-black/40 p-3 text-center"><p className="text-[13px] font-bold">{b.name}</p><p className="text-[17px] font-extrabold leading-tight">{pick(lang, prod(i.product_id))}</p><p className="text-[13px]">{t.made_today(dayText(lang, ymd(new Date())))}</p><p className="text-[13px]">{t.keep_cold}</p></div>))}</div> : <div className="mt-4"><Empty text={t.no_cups_yet} /></div>)}
      {what === 'receipt' && (last ? (
        <div className={`${paper} max-w-[232px] p-3 font-mono text-[12px] leading-tight`}>
          <p className="text-center text-[15px] font-bold">{b.name}</p><p className="text-center">{[b.market_name, b.stall_no].filter(Boolean).join(', ')}</p><p className="text-center">{b.phone}</p>
          <hr className="my-2 border-dashed border-black" /><p>{momentText(lang, last.created_at)}</p>
          {lines.map((l) => <p key={l.id} className="flex justify-between gap-2"><span>{lineText(data, l, lang)}</span><span>{num(l.line_kes)}</span></p>)}
          <hr className="my-2 border-dashed border-black" /><p className="flex justify-between font-bold"><span>{t.total}</span><span>{kes(last.amount_kes)}</span></p>{paid && ([[t.cash, paid.cash], ['M-Pesa', paid.mpesa], [t.credit, paid.credit]] as const).filter((x) => x[1] > 0).map(([k, v]) => <p key={k} className="flex justify-between"><span>{k}</span><span>{num(v)}</span></p>)}<p className="mt-2 text-center">{t.thank_you}</p>
        </div>
      ) : <div className="mt-4"><Empty text={t.no_sales_yet} /></div>)}
      <Btn className="no-print mt-5 w-full" big onClick={() => window.print()}><Printer size={20} />{t.print}</Btn>
    </Page>
  );
}
