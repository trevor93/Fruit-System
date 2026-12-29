// M-Pesa: every payment writes itself down with its name, day, time and code. When nobody has said what it bought, the
// Fruit Agent asks, and one tap or one word is the answer. Matching by hand is left only for what the app cannot tell.
import { useMemo, useState } from 'react';
import { AlertTriangle, ClipboardPaste, MoreHorizontal, RotateCcw, Sparkles, SmartphoneNfc } from 'lucide-react';
import { applyMatch, balances, businessDay, dayWords, describePayment, guessItems, hhmm, ignoreTxn, isUnpaid, kes, liveSales, normalizePhone, oddPayments, paidFor, parseMpesaSms, payerCustomer, receiveMpesa, reopenPayment, sum, waitingPayments, type Match, type MpesaTxn, type SaleItem } from '@fruit/shared';
import { useApp, useDay } from '@/lib/store';
import { dayText, momentText, pick, useBiz, useT } from '@/i18n';
import { DEMO, LIVE } from '@/lib/env';
import { FruitArt, artKey } from '@/brand/fruits';
import { HermesIcon, MpesaFull } from '@/components/ServiceIcons';
import { Btn, Card, Empty, Field, H2, Lamp, List, Page, Pill, Row, Segmented, Sheet, Stepper, cx, inputCls, numOf } from '@/components/ui';

export function Mpesa() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const day = useDay();
  const start = useBiz().business_day_start;
  const [span, setSpan] = useState<'today' | 'week' | 'all'>('today');
  const [paste, setPaste] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ phone: string; amount: string } | null>(null);
  const [open, setOpen] = useState<MpesaTxn | null>(null);
  const [say, setSay] = useState<MpesaTxn | null>(null);
  const [match, setMatch] = useState<MpesaTxn | null>(null);
  const wait = useMemo(() => waitingPayments(data), [data]);
  const odd = useMemo(() => oddPayments(data), [data.mpesa_txns]);
  const days = useMemo(() => {
    const from = span === 'today' ? day : span === 'week' ? new Date(Date.parse(`${day}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10) : '';
    const by = new Map<string, MpesaTxn[]>();
    for (const x of [...data.mpesa_txns].sort((a, b) => b.tx_time.localeCompare(a.tx_time)).slice(0, 1500)) { const k = businessDay(x.tx_time, start); if (k >= from && x.status !== 'suspicious') by.set(k, [...(by.get(k) ?? []), x]); }
    return [...by].slice(0, 45);
  }, [data.mpesa_txns, span, day]);
  const today = data.mpesa_txns.filter((x) => businessDay(x.tx_time, start) === day && x.status !== 'suspicious' && x.status !== 'ignored');
  const name = (x: MpesaTxn) => payerCustomer(data, x)?.name ?? (x.payer_name || x.phone || t.unknown_payer);
  return (
    <Page title={t.mpesa} back>
      <Lamp label={t.mp_today} value={sum(today, (x) => x.amount_kes)} foot={t.received_today(today.length)} right={<span className="shrink-0 self-start rounded-lg bg-white px-2 py-1"><MpesaFull className="h-7 w-auto" /></span>} />

      {!!wait.length && (
        <>
          <H2 right={<Pill tone="orange">{wait.length}</Pill>}><span className="flex items-center gap-2"><HermesIcon className="h-7 w-7" />{t.what_bought}</span></H2>
          <div className="grid gap-3">
            {wait.slice(0, 6).map((x) => (
              <Card key={x.id} className="!p-4">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-s16 font-bold">{name(x)}</p><p className="num text-s14 text-dim">{dayWords(businessDay(x.tx_time, start), day, lang === 'sw')} {hhmm(x.tx_time)} · {x.provider_tx_id}</p></div><span className="narrow shrink-0 whitespace-nowrap text-s28 font-extrabold">{kes(x.amount_kes)}</span></div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {guessItems(data, x, lang).map((g, i) => <button key={g.label} onClick={() => act((d, a) => describePayment(d, a, x.id, g.items).data, t.mp_written, true)} className={cx('press min-h-[48px] max-w-full rounded-full px-4 text-left text-[15px] font-bold', i === 0 ? 'bg-orange text-black' : 'border border-edge')}>{g.label}</button>)}
                  <button onClick={() => setSay(x)} className="press min-h-[48px] rounded-full border border-edge px-4 text-[15px] font-semibold">{t.mp_other}</button>
                  <button onClick={() => setMatch(x)} aria-label={t.mp_more} className="press grid h-12 w-12 place-items-center rounded-full border border-edge"><MoreHorizontal size={20} /></button>
                </div>
              </Card>
            ))}
            {wait.length > 6 && <p className="text-center text-s14 text-dim">{t.more_n(wait.length - 6)}</p>}
          </div>
        </>
      )}
      {odd.map((x) => (
        <Card key={x.id} className="mt-3 !border-rot !p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-s16 font-bold">{name(x)}</p><p className="num text-s14 text-dim">{x.provider_tx_id} · {momentText(lang, x.tx_time)}</p></div><span className="narrow shrink-0 whitespace-nowrap text-s28 font-extrabold">{kes(x.amount_kes)}</span></div>
          <p className="mt-2 flex items-start gap-2 text-s16 text-rot"><AlertTriangle size={20} className="mt-0.5 shrink-0" />{t.suspicious_hint}</p>
          <div className="mt-3 flex flex-wrap gap-2"><Btn tone="plain" onClick={() => setMatch(x)}>{t.choose}</Btn><Btn tone="quiet" onClick={() => act((d, a) => ignoreTxn(d, a, x.id), t.set_aside, true)}>{t.not_ours}</Btn></div>
        </Card>
      ))}

      <Segmented className="mt-7" label={t.mpesa} value={span} onChange={setSpan} options={[{ value: 'today', label: t.today }, { value: 'week', label: t.seven_days }, { value: 'all', label: t.all }]} />
      {!days.length && <div className="mt-4"><Empty text={t.no_mpesa} /></div>}
      {days.map(([k, list]) => (
        <section key={k}>
          <H2 right={<span className="num text-s14 text-dim">{kes(sum(list.filter((x) => x.status !== 'ignored'), (x) => x.amount_kes))}</span>}>{k === day ? t.today : dayText(lang, k, { weekday: 'short', day: 'numeric', month: 'short' })}</H2>
          <List>{list.map((x) => { const f = paidFor(data, x, lang); return <Row key={x.id} title={name(x)} sub={<><span className="num">{hhmm(x.tx_time)} · {x.provider_tx_id}</span>{f && <span className="block text-ink">{f}</span>}</>} value={kes(x.amount_kes)} valueSub={x.status === 'unmatched' ? <Pill tone="ripe">{t.mp_ask}</Pill> : x.status === 'ignored' ? t.tx_ignored : undefined} onClick={() => (x.status === 'unmatched' ? setSay(x) : setOpen(x))} />; })}</List>
        </section>
      ))}

      <div className="mt-7 grid gap-2">
        {DEMO && <Btn tone="plain" onClick={() => void import('@/lib/sample').then((m) => m.samplePayment())}><Sparkles size={18} />{t.mp_sample}</Btn>}
        <Btn tone="quiet" onClick={() => setAsk({ phone: '', amount: '' })}><SmartphoneNfc size={18} />{t.stk_ask}</Btn>
        <Btn tone="quiet" onClick={() => setPaste('')}><ClipboardPaste size={18} />{t.paste_sms}</Btn>
      </div>

      {open && (
        <Sheet open onClose={() => setOpen(null)} title={name(open)} footer={open.status === 'matched' ? <Btn tone="plain" className="w-full" onClick={() => { if (act((d, a) => reopenPayment(d, a, open.id), t.mp_reopened)) { const x = open; setOpen(null); setSay({ ...x, status: 'unmatched' }); } }}><RotateCcw size={18} />{t.mp_wrong}</Btn> : undefined}>
          <p className="narrow text-[44px] font-extrabold leading-none">{kes(open.amount_kes)}</p>
          <dl className="mt-5 grid gap-3">{([[t.mp_for, paidFor(data, open, lang) || t.tx_ignored], [t.day, dayText(lang, businessDay(open.tx_time, start), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })], [t.time, hhmm(open.tx_time)], [t.mp_code, open.provider_tx_id], ...(open.phone ? [[t.phone, open.phone]] : []), ...(open.account_ref ? [[t.mp_account, open.account_ref]] : [])] as Array<[string, string]>).map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line pb-3"><dt className="shrink-0 text-s14 text-dim">{k}</dt><dd className="num min-w-0 break-words text-right text-s16 font-semibold">{v}</dd></div>)}</dl>
        </Sheet>
      )}
      {say && <BoughtSheet x={say} onClose={() => setSay(null)} onMore={() => { const x = say; setSay(null); setMatch(x); }} />}
      {match && <PickSheet x={match} onClose={() => setMatch(null)} />}
      {paste !== null && <PasteSheet start={paste} onClose={() => setPaste(null)} />}
      {ask && <AskToPay ask={ask} setAsk={setAsk} />}
    </Page>
  );
}
/** What a payment bought, picked from the fruit: the total is what came in, whatever the tiles say. */
function BoughtSheet({ x, onClose, onMore }: { x: MpesaTxn; onClose: () => void; onMore: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const [n, setN] = useState<Record<string, number>>({});
  const tiles = useMemo(() => { const times = new Map<string, number>(); for (const l of data.sale_lines.slice(-1500)) if (l.price_item_id) times.set(l.price_item_id, (times.get(l.price_item_id) ?? 0) + 1); return data.price_items.filter((i) => i.active && i.product_id && i.kind !== 'crate').sort((a, b) => (times.get(b.id) ?? 0) - (times.get(a.id) ?? 0)); }, [data.price_items]);
  const picked = tiles.filter((i) => n[i.id]);
  const total = sum(picked, (i) => i.price_kes * n[i.id]!);
  const save = () => { const items: SaleItem[] = picked.map((i) => (i.kind === 'weight' ? { price_item_id: i.id, grams: i.qty * n[i.id]! } : { price_item_id: i.id, qty: n[i.id]! })); if (act((d, a) => describePayment(d, a, x.id, items).data, t.mp_written, true)) onClose(); };
  return (
    <Sheet open onClose={onClose} title={t.what_bought} footer={<div className="grid gap-2">{total > 0 && total !== x.amount_kes && <p className="text-center text-s14 text-dim">{t.mp_differs(kes(total), kes(x.amount_kes))}</p>}<Btn big className="w-full" disabled={!picked.length} onClick={save}>{t.mp_write(kes(x.amount_kes))}</Btn></div>}>
      <div className="mb-4 flex items-baseline justify-between gap-3"><span className="min-w-0"><span className="block break-words text-s16 font-bold">{x.payer_name || x.phone || t.unknown_payer}</span><span className="num block text-s14 text-dim">{momentText(lang, x.tx_time)} · {x.provider_tx_id}</span></span><span className="narrow shrink-0 text-s28 font-extrabold">{kes(x.amount_kes)}</span></div>
      <List>{tiles.map((i) => { const p = data.products.find((y) => y.id === i.product_id)!; return (
        <div key={i.id} className="flex min-h-[64px] items-center gap-3 py-2">
          <FruitArt k={artKey(p)} photo={p.photo} size={38} />
          <span className="min-w-0 flex-1"><span className="block break-words text-s16 font-semibold leading-snug">{pick(lang, p)}{i.kind === 'heap' ? `, ${t.heap_of(i.qty)}` : i.kind === 'weight' ? `, ${t.per_kilo}` : ''}</span><span className="num text-s14 text-dim">{kes(i.price_kes)}</span></span>
          <Stepper value={n[i.id] ?? 0} onChange={(v) => setN({ ...n, [i.id]: v })} label={pick(lang, p)} />
        </div>); })}</List>
      <Btn tone="quiet" className="mt-3 w-full" onClick={onMore}>{t.mp_more}</Btn>
    </Sheet>
  );
}
function PasteSheet({ start, onClose }: { start: string; onClose: () => void }) {
  const t = useT();
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const [text, setText] = useState(start);
  const read = () => {
    // Several messages can be pasted at once, one after another.
    let ok = 0;
    let bad = '';
    for (const p of text.split(/(?=\b[A-Z0-9]{10}\s+(?:Confirmed|Imethibitishwa))/i).filter((x) => x.trim())) {
      const r = parseMpesaSms(p);
      if (!r.ok) { bad = t[`sms_${r.reason}`]; continue; }
      if (act((d, a) => receiveMpesa(d, a, r.value, 'sms').data)) ok++;
    }
    if (ok) { toast(t.sms_read(ok)); onClose(); } else if (bad) toast(bad, 'err');
  };
  return <Sheet open onClose={onClose} title={t.paste_sms} footer={<Btn big className="w-full" disabled={!text.trim()} onClick={read}>{t.read_it}</Btn>}><Field label={t.paste_sms_hint}><textarea autoFocus className={cx(inputCls, 'min-h-[180px] py-3')} value={text} onChange={(e) => setText(e.target.value)} /></Field>{typeof navigator.clipboard?.readText === 'function' && <Btn tone="quiet" className="mt-1" onClick={() => void navigator.clipboard.readText().then(setText).catch(() => toast(t.paste_by_hand, 'warn'))}><ClipboardPaste size={18} />{t.from_clipboard}</Btn>}</Sheet>;
}
function AskToPay({ ask, setAsk }: { ask: { phone: string; amount: string }; setAsk: (x: { phone: string; amount: string } | null) => void }) {
  const t = useT();
  const toast = useApp((s) => s.toast);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={() => setAsk(null)} title={t.stk_ask} footer={<Btn big className="w-full" disabled={!LIVE || busy || !normalizePhone(ask.phone) || !numOf(ask.amount)} onClick={() => { setBusy(true); void import('@/lib/cloud').then((m) => m.requestStk({ phone: ask.phone, amount_kes: numOf(ask.amount), purpose: 'sale', ref_id: null })).then((r) => { setBusy(false); toast(r.error ?? t.stk_sent(ask.phone), r.error ? 'err' : 'ok'); if (!r.error) setAsk(null); }); }}>{busy ? t.wait : t.send}</Btn>}>
      <p className="mb-4 text-s16 text-dim">{LIVE ? t.stk_hint : t.stk_offline}</p>
      <div className="grid gap-4"><Field label={t.phone}><input className={inputCls} inputMode="tel" value={ask.phone} onChange={(e) => setAsk({ ...ask, phone: e.target.value })} /></Field><Field label={t.amount}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={ask.amount} onChange={(e) => setAsk({ ...ask, amount: e.target.value })} /></Field></div>
    </Sheet>
  );
}
/** Not fruit after all: a debt, an order, a sale already written, or money that is not the business's. */
function PickSheet({ x, onClose }: { x: MpesaTxn; onClose: () => void }) {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const bal = balances(data.credit_ledger);
  const use = (m: Match) => { if (act((d, a) => applyMatch(d, a, x.id, m), t.matched_ok, true)) onClose(); };
  const orders = data.orders.filter(isUnpaid).slice(-15).reverse();
  const people = data.customers.filter((c) => (bal.get(c.id) ?? 0) > 0);
  const sales = liveSales(data.sales).filter((s) => s.mpesa_status === 'pending').slice(-15).reverse();
  return (
    <Sheet open onClose={onClose} title={t.match_title(kes(x.amount_kes))} footer={<Btn tone="plain" className="w-full" onClick={() => { if (act((d, a) => ignoreTxn(d, a, x.id), t.set_aside, true)) onClose(); }}>{t.not_ours}</Btn>}>
      {!!orders.length && <><H2 className="!mt-0">{t.oda}</H2><List>{orders.map((o) => <Row key={o.id} title={`${o.code} · ${data.customers.find((c) => c.id === o.customer_id)?.name ?? ''}`} value={kes(o.total_kes)} onClick={() => use({ type: 'order', id: o.id, confidence: 1, why: 'chosen' })} />)}</List></>}
      {!!people.length && <><H2>{t.tab_madeni}</H2><List>{people.map((c) => <Row key={c.id} title={c.name} value={kes(bal.get(c.id) ?? 0)} onClick={() => use({ type: 'debt', id: c.id, confidence: 1, why: 'chosen' })} />)}</List></>}
      {!!sales.length && <><H2>{t.waiting_mpesa}</H2><List>{sales.map((s) => <Row key={s.id} title={t.sale_at(momentText(lang, s.created_at))} value={kes(s.mpesa_kes)} onClick={() => use({ type: 'sale', id: s.id, confidence: 1, why: 'chosen' })} />)}</List></>}
      {!orders.length && !people.length && !sales.length && <p className="text-s16 text-dim">{t.nothing_open}</p>}
    </Sheet>
  );
}
