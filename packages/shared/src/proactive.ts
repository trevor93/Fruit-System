// What the Fruit Agent brings up by itself. Pure: the book and the time go in, a short list comes out, the most pressing
// first. Each has a key, so it is said once, and it leaves the list as soon as its reason is gone.
import { alerts, COMPLIANCE_NAMES } from './alerts';
import { bought, brief } from './briefs';
import { nextUp, occurrences } from './calendar';
import { dueList } from './compliance';
import * as E from './engine';
import type { Actor } from './engine';
import type { ToolCall, Waiting } from './intent';
import { balances, debtors } from './ledger';
import { customerFacts, firstName, giftName, newFaces, payerCustomer, rewardRule } from './loyalty';
import { addDays, businessDay, dayWords, hhmm, hourOf, kes, num, plural, sum } from './money';
import { guessItems, oddPayments, waitingPayments } from './payments';
import { type Action, canUser } from './permissions';
import { buyingPlan } from './plan';
import { biz, type FruitData, type ID, type Lang, type SoundId } from './types';

/** What the phone does after a tool ran: open a screen, change the look, ring a sound, open WhatsApp. */
export interface Fx { go?: string; intent?: string; lang?: Lang; theme?: 'light' | 'dark'; voice?: boolean; lock?: true; pin?: { staff_id: ID; pin: string }; wa?: { to: string; body: string; id?: ID }; sound?: SoundId; live?: true }
/** A button under what the agent says: it runs a tool, says something for the person, or does something on the phone. */
export interface Chip { label: string; call?: ToolCall; confirmed?: boolean; say?: string; fx?: Fx }
/** What was talked about last, so "it", "her" and "the same" mean something. */
export interface Focus {
  customer?: string; product?: string; supplier?: string; staff?: string; order?: string; event?: string;
  /** The code of the payment that was asked about. */ txn?: string;
  /** Whom "her" and "them" mean, and the tool that ran last. */ who?: 'customer' | 'supplier' | 'staff'; tool?: string;
  /** The last thing written, which "make it five" changes, and when. */ call?: ToolCall; at?: number;
}
export type NudgeKind = 'payment' | 'paid' | 'odd' | 'order' | 'alarm' | 'calendar' | 'price' | 'close' | 'sell' | 'plan' | 'reward' | 'favourite' | 'face' | 'quiet' | 'birthday' | 'debt' | 'licence' | 'count' | 'supplier';
export interface Nudge { key: string; kind: NudgeKind; need: Action; title: string; body: string; chips: Chip[]; go: string; urgent?: boolean; focus?: Focus; next?: Waiting }

export function nudges(d: FruitData, now: Date, lang: Lang, a: Actor): Nudge[] {
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  const b = biz(d);
  const today = businessDay(now, b.business_day_start);
  const hour = hourOf(now);
  const time = hhmm(now);
  const owner = a.role === 'owner';
  const out: Nudge[] = [];
  const ago = (x: string) => now.getTime() - Date.parse(x);

  for (const t of waitingPayments(d).filter((x) => ago(x.tx_time) < 36 * 3600_000).slice(0, 12)) {
    const who = payerCustomer(d, t)?.name ?? (t.payer_name || t.phone || 'M-Pesa');
    out.push({
      key: `pay:${t.id}`, kind: 'payment', need: 'sell', go: 'mpesa', urgent: true, title: L(`${kes(t.amount_kes)} from ${who}`, `${kes(t.amount_kes)} kutoka kwa ${who}`),
      body: `${businessDay(t.tx_time, b.business_day_start) === today ? '' : `${L('Yesterday', 'Jana')}, `}${hhmm(t.tx_time)} · ${t.provider_tx_id}. ${L('What did they buy?', 'Alinunua nini?')}`,
      chips: guessItems(d, t, lang).map((g) => ({ label: g.label, call: { tool: 'describe_payment', args: { code: t.provider_tx_id, picks: g.items } } })), focus: { txn: t.provider_tx_id, customer: payerCustomer(d, t)?.name },
    });
  }
  for (const t of d.mpesa_txns.filter((x) => x.status === 'matched' && (x.matched_type === 'debt' || x.matched_type === 'order') && ago(x.created_at) < 5 * 60_000 && ago(x.created_at) >= 0)) {
    const o = d.orders.find((x) => x.id === t.matched_id);
    const c = d.customers.find((x) => x.id === (o?.customer_id ?? t.matched_id));
    const left = c ? balances(d.credit_ledger).get(c.id) ?? 0 : 0;
    out.push({
      key: `paid:${t.id}`, kind: 'paid', need: 'sell', go: 'mpesa', urgent: true, title: L(`${kes(t.amount_kes)} from ${c?.name ?? t.payer_name}`, `${kes(t.amount_kes)} kutoka kwa ${c?.name ?? t.payer_name}`),
      body: o ? L(`Order ${o.code} is paid.`, `Oda ${o.code} imelipwa.`) : left > 0 ? L(`Taken off the debt. ${kes(left)} is left.`, `Imepunguza deni. Limebaki ${kes(left)}.`) : L('The debt is cleared.', 'Deni limeisha.'),
      chips: owner && !o ? [{ label: L('It was for fruit', 'Ilikuwa ya matunda'), call: { tool: 'reopen_payment', args: { code: t.provider_tx_id } } }] : [], focus: { customer: c?.name },
    });
  }
  if (owner) for (const t of oddPayments(d).slice(0, 2)) out.push({
    key: `odd:${t.id}`, kind: 'odd', need: 'reconcile', go: 'mpesa', urgent: true, title: L(`Check this payment: ${kes(t.amount_kes)}`, `Kagua malipo haya: ${kes(t.amount_kes)}`),
    body: L(`${t.payer_name || t.phone}, ${t.provider_tx_id}. The message looks wrong. Look in your own M-Pesa before you give anything out.`, `${t.payer_name || t.phone}, ${t.provider_tx_id}. Ujumbe huu una shaka. Angalia M-Pesa yako kwanza.`),
    chips: [{ label: L('Not ours, set it aside', 'Si yetu, weka kando'), call: { tool: 'set_aside_payment', args: { code: t.provider_tx_id } } }],
  });

  const all = alerts(d, now, lang, owner);
  for (const x of all.filter((y) => y.key.startsWith('order:'))) {
    const o = d.orders.find((y) => y.id === x.ref);
    if (!o) continue;
    out.push({ key: x.key, kind: 'order', need: 'orders', go: 'oda', urgent: x.severity === 'alarm', title: x.title, body: `${d.customers.find((c) => c.id === o.customer_id)?.name ?? ''}. ${x.body}`, chips: [{ label: L('It is packed', 'Imepakiwa'), call: { tool: 'update_order', args: { code: o.code, status: 'packed' } } }], focus: { order: o.code } });
  }
  for (const x of all.filter((y) => /^(count|cash|late):/.test(y.key))) out.push({ key: x.key, kind: 'count', need: 'see_costs', go: x.go, title: x.title, body: x.body, chips: [] });

  const mine = E.ringsFor(d, a.id);
  const missed = occurrences(mine, today, today).filter((o) => !o.done && o.at && o.at < time).pop();
  if (missed) out.push({
    key: `cal:${missed.event.id}:${missed.on}`, kind: 'calendar', need: 'sell', go: 'kalenda', title: `${missed.event.title}, ${missed.at}`, body: L('Is it done?', 'Imekamilika?'), focus: { event: missed.event.title },
    chips: [{ label: missed.event.kind === 'pay' ? L('Paid', 'Imelipwa') : L('Done', 'Tayari'), call: { tool: 'finish_event', args: { event: missed.event.title, id: missed.event.id, date: missed.on } } }, ...(missed.event.repeat === 'none' ? [{ label: L('Move to tomorrow', 'Sogeza hadi kesho'), call: { tool: 'move_event', args: { event: missed.event.title, id: missed.event.id, date: addDays(today, 1) } } }] : [])],
  });
  if (owner) {
    const p = d.purchases.filter((x) => !x.priced && !x.deleted_at).pop();
    const lines = p ? d.purchase_lines.filter((l) => l.purchase_id === p.id) : [];
    if (p && lines.length === 1) {
      const f = d.products.find((x) => x.id === lines[0]!.product_id);
      out.push({ key: `price:${p.id}`, kind: 'price', need: 'see_costs', go: 'nunua', title: L(`What did the ${f?.name_en.toLowerCase()} cost?`, `${f?.name_sw} ziligharimu ngapi?`), body: L(`${d.staff.find((s) => s.id === p.staff_id)?.name ?? ''} bought ${bought(d, lines[0]!, 'en')}.`, `${d.staff.find((s) => s.id === p.staff_id)?.name ?? ''} alinunua ${bought(d, lines[0]!, 'sw')}.`), chips: [], next: { tool: 'price_purchase', args: { product: f?.name_en }, field: 'cost_kes' } });
    } else if (p) out.push({ key: `price:${p.id}`, kind: 'price', need: 'see_costs', go: 'nunua', title: L('A purchase has no prices yet', 'Ununuzi hauna bei bado'), body: lines.map((l) => `${L(d.products.find((x) => x.id === l.product_id)?.name_en ?? '', d.products.find((x) => x.id === l.product_id)?.name_sw ?? '')} ${bought(d, l, lang)}`).join(', '), chips: [{ label: L('Open it', 'Fungua'), fx: { go: 'nunua' } }] });
  }

  // The day's own rhythm: sell what is ripe after noon, close at closing time, then tomorrow's list.
  const ripe = all.filter((x) => x.key.startsWith('sell:'));
  if (owner && hour >= 12 && ripe.length) out.push({ key: `sell:${today}`, kind: 'sell', need: 'markdown', go: 'stoo', title: ripe.length === 1 ? ripe[0]!.title : L(`${num(ripe.length)} fruits must sell today`, `Matunda ${num(ripe.length)} yauzwe leo`), body: ripe.length === 1 ? ripe[0]!.body : ripe.map((x) => { const p = d.products.find((y) => y.id === x.ref); return L(p?.name_en ?? '', p?.name_sw ?? ''); }).join(', '), chips: [{ label: L('Lower their prices', 'Punguza bei zake'), call: { tool: 'mark_down_all', args: {} } }, { label: L('Show me', 'Nionyeshe'), call: { tool: 'get_sell_today', args: {} } }] });
  const closed = d.cash_sessions.some((c) => c.day === today && c.staff_id === a.id && c.status === 'closed');
  const sold = d.sales.some((s) => s.staff_id === a.id && s.cash_kes > 0 && !s.void_of && businessDay(s.created_at, b.business_day_start) === today);
  if (sold && !closed && time >= b.opening_hours.close) out.push({ key: `close:${today}`, kind: 'close', need: 'close_own', go: 'funga', title: L('Time to close the day', 'Muda wa kufunga siku'), body: L('Count the cash and tell me how much is in the box.', 'Hesabu pesa uniambie kuna ngapi kwenye kasha.'), chips: [{ label: L('Count the fruit too', 'Hesabu matunda pia'), fx: { go: 'funga' } }], next: { tool: 'close_day', args: {}, field: 'counted_cash' } });
  if (owner && hour >= 18) {
    const plan = buyingPlan(d, addDays(today, 1));
    if (plan.lines.length) out.push({ key: `plan:${today}`, kind: 'plan', need: 'buy', go: 'nunua', title: L("Tomorrow's buying list is ready", 'Orodha ya kesho iko tayari'), body: plan.lines.slice(0, 4).map((l) => { const p = d.products.find((x) => x.id === l.product_id); return `${L(p?.name_en ?? '', p?.name_sw ?? '')} ${bought(d, l, lang)}`; }).join(', '), chips: [{ label: L('Ring me at 4:30 to buy', 'Niamshe 4:30 ninunue'), call: { tool: 'book_event', args: { title: L('Buy fruit at the market', 'Nunua matunda sokoni'), date: addDays(today, 1), time: '04:30' } } }, { label: L('Show the list', 'Nionyeshe orodha'), call: { tool: 'buying_plan', args: { date: addDays(today, 1) } } }] });
  }

  if (canUser({ role: a.role, permissions: a.permissions ?? {}, active: true }, 'customers')) {
    const facts = customerFacts(d, today);
    const rule = { ...rewardRule(d), gift: giftName(rewardRule(d).gift, lang) };
    const treat = facts.filter((f) => f.ready && f.days_since !== null && f.days_since <= 2)[0];
    if (treat) out.push({
      key: `gift:${treat.customer.id}:${treat.visits - treat.since_gift}`, kind: 'reward', need: 'customers', go: 'wateja', focus: { customer: treat.customer.name }, title: L(`${treat.customer.name} has earned ${rule.gift}`, `${treat.customer.name} amestahili zawadi: ${rule.gift}`),
      body: L(`${plural(treat.since_gift, 'visit')} since the last gift, ${kes(treat.spent_30)} in 30 days. A small thank-you keeps them coming.`, `Ziara ${num(treat.since_gift)} tangu zawadi ya mwisho, ${kes(treat.spent_30)} ndani ya siku 30. Asante ndogo huwarudisha.`),
      chips: [{ label: L('Give it', 'Mpe'), call: { tool: 'give_reward', args: { customer: treat.customer.name } } }, ...(treat.customer.phone ? [{ label: L('Tell them on WhatsApp', 'Mwambie kwa WhatsApp'), call: { tool: 'message_customer', args: { customer: treat.customer.name, message: L(`Hello ${firstName(treat.customer.name)}, thank you for coming back to ${b.name}! Pick up ${rule.gift} on your next visit.`, `Habari ${firstName(treat.customer.name)}, asante kwa kurudi ${b.name}! Chukua zawadi yako (${rule.gift}) ukija tena.`) } } }] : [])],
    });
    const fav = facts.filter((f) => !f.customer.favourite && f.visits_30 >= 12 && f !== treat)[0];
    if (owner && fav) out.push({ key: `fav:${fav.customer.id}`, kind: 'favourite', need: 'customers', go: 'wateja', focus: { customer: fav.customer.name }, title: L(`${fav.customer.name} comes a lot: ${plural(fav.visits_30, 'visit')} in 30 days`, `${fav.customer.name} huja sana: ziara ${num(fav.visits_30)} ndani ya siku 30`), body: fav.usual[0] ? L(`Usually takes ${fav.usual[0].label.toLowerCase()}. Shall I mark them as a favourite?`, `Hununua ${fav.usual[0].label}. Nimweke kwenye wapendwa?`) : L('Shall I mark them as a favourite?', 'Nimweke kwenye wapendwa?'), chips: [{ label: L('Yes, a favourite', 'Ndiyo, mpendwa'), call: { tool: 'edit_customer', args: { customer: fav.customer.name, favourite: true } } }] });
    const face = newFaces(d, today)[0];
    if (face) out.push({ key: `face:${face.phone || face.name}`, kind: 'face', need: 'customers', go: 'wateja', title: L(`${face.name} has paid on ${face.days} days this month`, `${face.name} amelipa siku ${face.days} mwezi huu`), body: L(`${kes(face.spent)} in all, and is not in your customers yet.`, `Jumla ${kes(face.spent)}, na bado hayuko kwenye wateja wako.`), chips: [{ label: L('Save as a customer', 'Mhifadhi kama mteja'), call: { tool: 'add_customer', args: { name: face.name, ...(face.phone ? { phone: face.phone } : {}) } } }] });
    const quiet = facts.filter((f) => f.missing && f.customer.phone && (f.days_since ?? 0) <= 45).sort((x, y) => y.visits - x.visits)[0];
    if (owner && quiet) out.push({ key: `quiet:${quiet.customer.id}:${quiet.last_on}`, kind: 'quiet', need: 'customers', go: 'wateja', focus: { customer: quiet.customer.name }, title: L(`${quiet.customer.name} has not come for ${plural(quiet.days_since ?? 0, 'day')}`, `${quiet.customer.name} hajaja siku ${num(quiet.days_since ?? 0)}`), body: quiet.usual[0] ? L(`Usually takes ${quiet.usual[0].label.toLowerCase()}.`, `Hununua ${quiet.usual[0].label}.`) : '', chips: [{ label: L('Say hello on WhatsApp', 'Msalimie kwa WhatsApp'), call: { tool: 'message_customer', args: { customer: quiet.customer.name, message: L(`Hello ${firstName(quiet.customer.name)}, we have missed you at ${b.name}. Fresh fruit came in today, come and see us.`, `Habari ${firstName(quiet.customer.name)}, tumekukosa ${b.name}. Matunda mabichi yamefika leo, karibu.`) } } }] });
    const born = d.customers.find((c) => c.birthday === today.slice(5));
    if (born) out.push({ key: `bday:${born.id}:${today}`, kind: 'birthday', need: 'customers', go: 'wateja', focus: { customer: born.name }, title: L(`${born.name} has a birthday today`, `Leo ni siku ya kuzaliwa ya ${born.name}`), body: L('A message goes a long way.', 'Ujumbe mdogo humfurahisha.'), chips: born.phone ? [{ label: L('Send a wish', 'Tuma heri'), call: { tool: 'message_customer', args: { customer: born.name, message: L(`Happy birthday, ${firstName(born.name)}! From all of us at ${b.name}.`, `Heri ya siku ya kuzaliwa, ${firstName(born.name)}! Kutoka kwetu sote ${b.name}.`) } } }] : [] });
  }
  if (owner) {
    const open = new Set(d.outbox.filter((o) => o.purpose === 'reminder' && !o.deleted_at && ago(o.created_at) < 6 * 86_400_000).map((o) => o.customer_id));
    const old = debtors(d.customers, d.credit_ledger, today).filter((x) => x.oldest_days > 14 && x.party.phone && !open.has(x.party.id));
    if (old.length) out.push({ key: `debt:${today}`, kind: 'debt', need: 'reminders', go: 'madeni', title: L(`${plural(old.length, 'person has', 'people have')} owed you for over two weeks`, `Watu ${num(old.length)} hawajalipa deni kwa zaidi ya wiki mbili`), body: L(`Together ${kes(sum(old, (x) => x.balance))}. The oldest is ${old.reduce((x, y) => (y.oldest_days > x.oldest_days ? y : x)).party.name}.`, `Jumla ${kes(sum(old, (x) => x.balance))}. Wa zamani zaidi ni ${old.reduce((x, y) => (y.oldest_days > x.oldest_days ? y : x)).party.name}.`), chips: [{ label: L('Write polite reminders', 'Andika vikumbusho'), call: { tool: 'draft_reminders', args: { customers: old.slice(0, 20).map((x) => x.party.name) } } }] });
    for (const x of dueList(d.compliance_items, today).filter((y) => y.days_left <= 7).slice(0, 2)) {
      const n = COMPLIANCE_NAMES[x.item.kind];
      out.push({ key: `due:${x.item.id}:${x.item.next_due_on}`, kind: 'licence', need: 'compliance', go: 'leseni', title: x.days_left < 0 ? L(`${n[0]} is ${plural(-x.days_left, 'day')} late`, `${n[1]} imepita siku ${num(-x.days_left)}`) : L(`${n[0]} is due ${dayWords(x.item.next_due_on, today)}`, `${n[1]} inaisha ${dayWords(x.item.next_due_on, today, true)}`), body: x.item.note ?? '', chips: [{ label: L('It is done', 'Imefanywa'), call: { tool: 'mark_compliance_done', args: { kind: x.item.kind } } }, { label: L('Remind me tomorrow at 9', 'Nikumbushe kesho saa tatu'), call: { tool: 'book_event', args: { title: L(`Renew: ${n[0].toLowerCase()}`, `Fanya upya: ${n[1].toLowerCase()}`), date: addDays(today, 1), time: '09:00' } } }] });
    }
    for (const x of all.filter((y) => y.key.startsWith('supplier:'))) out.push({ key: `${x.key}:${today}`, kind: 'supplier', need: 'suppliers', go: 'wasambazaji', title: x.title, body: x.body, chips: [] });
  }
  return out.filter((n) => canUser({ role: a.role, permissions: a.permissions ?? {}, active: true }, n.need));
}

/** The first words of a talk: how the day stands, and what is booked next. */
export function dayLine(d: FruitData, now: Date, lang: Lang, a: Actor): string {
  const L = (en: string, sw: string) => (lang === 'sw' ? sw : en);
  const today = businessDay(now, biz(d).business_day_start);
  const h = hourOf(now);
  const lines = a.role === 'owner' && d.sales.length ? brief(d, h < 11 && h >= 4 ? 'dawn' : 'midday', now, lang) : [];
  const next = nextUp(E.ringsFor(d, a.id), today, hhmm(now), 1);
  return [lines[0], next ? L(`Next: ${next.event.title}, ${dayWords(next.on, today)}${next.at ? ` at ${next.at}` : ''}.`, `Kinachofuata: ${next.event.title}, ${dayWords(next.on, today, true)}${next.at ? ` ${next.at}` : ''}.`) : ''].filter(Boolean).join(' ');
}
