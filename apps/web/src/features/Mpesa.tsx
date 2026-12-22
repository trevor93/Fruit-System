// M-Pesa (section 8 item 11): payments with no owner yet and what each most likely is, paste an SMS, ask a customer to pay.
import { useMemo, useState } from 'react';
import { AlertTriangle, ClipboardPaste, SmartphoneNfc } from 'lucide-react';
import { applyMatch, balances, hhmm, ignoreTxn, isUnpaid, kes, normalizePhone, parseMpesaSms, pendingMpesa, receiveMpesa, suggest, sum, ymd, type Match, type MpesaTxn } from '@fruit/shared';
import { useApp, useDay } from '@/lib/store';
import { useT } from '@/i18n';
import { LIVE } from '@/lib/env';
import { MpesaFull } from '@/components/ServiceIcons';
import { Btn, Card, Empty, Field, H2, List, Page, Pill, Row, Segmented, Sheet, cx, inputCls, numOf } from '@/components/ui';

export function Mpesa() {
  const t = useT();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const toast = useApp((s) => s.toast);
  const now = useApp((s) => s.now);
  const day = useDay();
  const [tab, setTab] = useState<'open' | 'all'>('open');
  const [paste, setPaste] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ phone: string; amount: string } | null>(null);
  const [pick, setPick] = useState<MpesaTxn | null>(null);
  const [busy, setBusy] = useState(false);
  const open = data.mpesa_txns.filter((x) => x.status === 'unmatched' || x.status === 'suspicious').slice().reverse();
  const pending = useMemo(() => pendingMpesa(data, now), [data, now]);
  const today = data.mpesa_txns.filter((x) => ymd(x.tx_time) === day && x.status !== 'suspicious');
  const what = (m: Match): string => m.type === 'order' ? `${t.order} ${data.orders.find((o) => o.id === m.id)?.code ?? ''}` : m.type === 'debt' ? t.debt_of(data.customers.find((c) => c.id === m.id)?.name ?? '') : m.type === 'sale' ? t.sale_at(hhmm(data.sales.find((s) => s.id === m.id)?.created_at ?? new Date().toISOString())) : t.no_guess;
  const readSms = () => {
    // Several messages can be pasted at once, one after another.
    const parts = (paste ?? '').split(/(?=\b[A-Z0-9]{10}\s+(?:Confirmed|Imethibitishwa))/i).filter((x) => x.trim());
    let ok = 0;
    let bad = '';
    for (const p of parts) {
      const r = parseMpesaSms(p);
      if (!r.ok) { bad = t[`sms_${r.reason}`]; continue; }
      if (act((d, a) => receiveMpesa(d, a, r.value, 'sms').data)) ok++;
    }
    if (ok) { toast(t.sms_read(ok)); setPaste(null); } else if (bad) toast(bad, 'err');
  };
  return (
    <Page title={t.mpesa} back>
      <div className="flex items-end justify-between gap-3"><div><div className="narrow text-s64 font-extrabold"><span className="mr-1 align-top text-s28 text-dim">KSh</span>{sum(today, (x) => x.amount_kes).toLocaleString('en-KE')}</div><p className="text-s16 text-dim">{t.received_today(today.length)}</p></div><span className="mb-6 rounded-lg bg-white px-2 py-1"><MpesaFull className="h-7 w-auto" /></span></div>
      <div className="my-4 grid grid-cols-2 gap-2"><Btn tone="plain" onClick={() => setPaste('')}><ClipboardPaste size={18} />{t.paste_sms}</Btn><Btn tone="plain" onClick={() => setAsk({ phone: '', amount: '' })}><SmartphoneNfc size={18} />{t.stk_ask}</Btn></div>
      <Segmented label={t.mpesa} value={tab} onChange={setTab} options={[{ value: 'open', label: open.length ? `${t.to_match} (${open.length})` : t.to_match }, { value: 'all', label: t.all }]} />
      <div className="mt-4 grid gap-3">
        {tab === 'open' ? (
          <>
            {!open.length && <Empty text={t.all_matched} />}
            {open.map((x) => { const m = suggest(data, x.id); const bad = x.status === 'suspicious'; return (
              <Card key={x.id} className={bad ? '!border-rot' : ''}>
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-s16 font-bold">{x.payer_name || x.phone || t.unknown_payer}</p><p className="text-s14 text-dim">{x.provider_tx_id} · {hhmm(x.tx_time)}{x.account_ref ? ` · ${x.account_ref}` : ''}</p></div><span className="narrow text-s28 font-extrabold">{kes(x.amount_kes)}</span></div>
                {bad ? <p className="mt-2 flex items-start gap-2 text-s16 text-rot"><AlertTriangle size={20} className="mt-0.5 shrink-0" />{t.suspicious_hint}</p> : <p className="mt-2 text-s16">{m.type === 'none' ? t.no_guess : t.looks_like(what(m))}</p>}
                <div className="mt-3 flex flex-wrap gap-2">{!bad && m.type !== 'none' && <Btn onClick={() => act((d, a) => applyMatch(d, a, x.id, m), t.matched_ok)}>{t.yes_match}</Btn>}<Btn tone="plain" onClick={() => setPick(x)}>{t.choose}</Btn><Btn tone="quiet" onClick={() => act((d, a) => ignoreTxn(d, a, x.id), t.set_aside)}>{t.not_ours}</Btn></div>
              </Card>
            ); })}
            {!!pending.length && <><H2>{t.waiting_mpesa}</H2><List>{pending.slice(-20).reverse().map((s) => <Row key={s.id} title={kes(s.mpesa_kes)} sub={`${ymd(s.created_at)} ${hhmm(s.created_at)} · ${data.staff.find((p) => p.id === s.staff_id)?.name ?? ''}`} valueSub={<Pill tone="ripe">{t.not_seen}</Pill>} />)}</List></>}
          </>
        ) : data.mpesa_txns.length ? <List>{data.mpesa_txns.slice(-80).reverse().map((x) => <Row key={x.id} title={x.payer_name || x.phone} sub={`${x.provider_tx_id} · ${ymd(x.tx_time)} ${hhmm(x.tx_time)}`} value={kes(x.amount_kes)} valueSub={<Pill tone={x.status === 'matched' ? 'leaf' : x.status === 'suspicious' ? 'rot' : 'dim'}>{t[`tx_${x.status}`]}</Pill>} />)}</List> : <Empty text={t.no_mpesa} />}
      </div>
      {paste !== null && <Sheet open onClose={() => setPaste(null)} title={t.paste_sms} footer={<Btn big className="w-full" disabled={!paste.trim()} onClick={readSms}>{t.read_it}</Btn>}><Field label={t.paste_sms_hint}><textarea autoFocus className={cx(inputCls, 'min-h-[180px] py-3')} value={paste} onChange={(e) => setPaste(e.target.value)} /></Field>{typeof navigator.clipboard?.readText === 'function' && <Btn tone="quiet" className="mt-1" onClick={() => void navigator.clipboard.readText().then(setPaste).catch(() => toast(t.paste_by_hand, 'warn'))}><ClipboardPaste size={18} />{t.from_clipboard}</Btn>}</Sheet>}
      {ask && (
        <Sheet open onClose={() => setAsk(null)} title={t.stk_ask} footer={<Btn big className="w-full" disabled={!LIVE || busy || !normalizePhone(ask.phone) || !numOf(ask.amount)} onClick={() => { setBusy(true); void import('@/lib/cloud').then((m) => m.requestStk({ phone: ask.phone, amount_kes: numOf(ask.amount), purpose: 'sale', ref_id: null })).then((r) => { setBusy(false); toast(r.error ?? t.stk_sent(ask.phone), r.error ? 'err' : 'ok'); if (!r.error) setAsk(null); }); }}>{busy ? t.wait : t.send}</Btn>}>
          <p className="mb-4 text-s16 text-dim">{LIVE ? t.stk_hint : t.stk_offline}</p>
          <div className="grid gap-4"><Field label={t.phone}><input className={inputCls} inputMode="tel" value={ask.phone} onChange={(e) => setAsk({ ...ask, phone: e.target.value })} /></Field><Field label={t.amount}><input className={cx(inputCls, 'num')} inputMode="numeric" placeholder="KSh" value={ask.amount} onChange={(e) => setAsk({ ...ask, amount: e.target.value })} /></Field></div>
        </Sheet>
      )}
      {pick && <PickSheet x={pick} onClose={() => setPick(null)} />}
    </Page>
  );
}
function PickSheet({ x, onClose }: { x: MpesaTxn; onClose: () => void }) {
  const t = useT();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const bal = balances(data.credit_ledger);
  const use = (m: Match) => { if (act((d, a) => applyMatch(d, a, x.id, m), t.matched_ok)) onClose(); };
  const orders = data.orders.filter(isUnpaid).slice(-15).reverse();
  const people = data.customers.filter((c) => (bal.get(c.id) ?? 0) > 0);
  const sales = data.sales.filter((s) => s.mpesa_status === 'pending' && s.status === 'complete').slice(-15).reverse();
  return (
    <Sheet open onClose={onClose} title={t.match_title(kes(x.amount_kes))}>
      {!!orders.length && <><H2 className="!mt-0">{t.oda}</H2><List>{orders.map((o) => <Row key={o.id} title={`${o.code} · ${data.customers.find((c) => c.id === o.customer_id)?.name ?? ''}`} value={kes(o.total_kes)} onClick={() => use({ type: 'order', id: o.id, confidence: 1, why: 'chosen' })} />)}</List></>}
      {!!people.length && <><H2>{t.tab_madeni}</H2><List>{people.map((c) => <Row key={c.id} title={c.name} value={kes(bal.get(c.id) ?? 0)} onClick={() => use({ type: 'debt', id: c.id, confidence: 1, why: 'chosen' })} />)}</List></>}
      {!!sales.length && <><H2>{t.waiting_mpesa}</H2><List>{sales.map((s) => <Row key={s.id} title={t.sale_at(`${ymd(s.created_at)} ${hhmm(s.created_at)}`)} value={kes(s.mpesa_kes)} onClick={() => use({ type: 'sale', id: s.id, confidence: 1, why: 'chosen' })} />)}</List></>}
      {!orders.length && !people.length && !sales.length && <p className="text-s16 text-dim">{t.nothing_open}</p>}
    </Sheet>
  );
}
