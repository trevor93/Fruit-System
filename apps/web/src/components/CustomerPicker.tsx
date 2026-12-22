// Find a customer by name, nickname or phone, or add a new one on the spot.
import { useMemo, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import { balances, findByName, kes, saveCustomer } from '@fruit/shared';
import { useApp } from '@/lib/store';
import { useT } from '@/i18n';
import { Btn, Field, List, Row, cx, inputCls } from './ui';

export function CustomerPicker({ value, onPick }: { value: string | null; onPick: (id: string | null) => void }) {
  const t = useT();
  const data = useApp((s) => s.data);
  const act = useApp((s) => s.act);
  const [q, setQ] = useState('');
  const [phone, setPhone] = useState('');
  const bal = useMemo(() => balances(data.credit_ledger), [data.credit_ledger]);
  const picked = data.customers.find((c) => c.id === value);
  if (picked) return <List><Row title={picked.name} sub={(bal.get(picked.id) ?? 0) > 0 ? t.owes(kes(bal.get(picked.id) ?? 0)) : picked.phone || picked.location_text} value={<span className="text-s14 text-accent">{t.change}</span>} onClick={() => onPick(null)} /></List>;
  const recent = [...data.customers].sort((a, b) => (bal.get(b.id) ?? 0) - (bal.get(a.id) ?? 0));
  const hits = (q.trim() ? [...new Set([...findByName(data.customers, q, (c) => [c.name, c.nickname]), ...data.customers.filter((c) => /\d{3}/.test(q) && c.phone.includes(q.replace(/^0/, '')))])] : recent).slice(0, 5);
  const add = () => {
    let id = '';
    if (act((d, a) => { const r = saveCustomer(d, a, { name: q.trim(), phone: phone.trim() }); id = r.id; return r.data; })) onPick(id);
  };
  return (
    <div className="grid gap-2">
      <label className="relative block"><span className="sr-only">{t.find_customer}</span><Search size={20} className="absolute left-3 top-3.5 text-dim" /><input type="search" className={cx(inputCls, 'pl-10')} placeholder={t.find_customer} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {!!hits.length && <List>{hits.map((c) => <Row key={c.id} title={c.name} sub={[c.nickname, c.location_text].filter(Boolean).join(', ')} value={(bal.get(c.id) ?? 0) > 0 ? kes(bal.get(c.id) ?? 0) : undefined} tone="rot" onClick={() => onPick(c.id)} />)}</List>}
      {q.trim().length > 1 && !hits.some((c) => c.name.toLowerCase() === q.trim().toLowerCase()) && (
        <div className="flex items-end gap-2"><Field label={t.new_customer(q.trim())} className="flex-1"><input className={inputCls} inputMode="tel" placeholder={t.phone} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field><Btn tone="plain" onClick={add}><UserPlus size={18} />{t.add}</Btn></div>
      )}
    </div>
  );
}
