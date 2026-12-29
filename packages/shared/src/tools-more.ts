// The rest of what the Fruit Agent can do, so nothing in the app needs a hand: M-Pesa, closing, suppliers, customers and
// gifts, the staff and what each may do, settings, the calendar, messages, and what it is asked to keep in mind.
import { z } from 'zod';
import { COMPLIANCE_NAMES, sellToday } from './alerts';
import { bought, brief } from './briefs';
import { dayMoney } from './cash';
import { cap, addDays, businessDay, dayWords, hhmm, hourOf, kes, num, plural, sum, tidyPhone } from './money';
import { CATALOGUE, listOf, wordsFor } from './catalogue';
import * as E from './engine';
import { eventKind, isSound, nextUp, occurrences, repeatWords, SOUNDS, whenWords } from './calendar';
import { findByName } from './fuzzy';
import type { ToolCall } from './intent';
import { balances } from './ledger';
import { customerFacts, firstName, giftName, payerCustomer, rewardRule, type CustomerFacts } from './loyalty';
import { parseMpesaSms } from './mpesa';
import { boughtWith, guessItems, itemWords, paidFor, waitingPayments } from './payments';
import { ACTION_GROUPS, allowedActions, can as roleCan, canUser, OWNER_ONLY, type Action } from './permissions';
import { buyingPlan } from './plan';
import { dayLine, nudges, type Chip } from './proactive';
import { periodDays, report } from './reports';
import { lowered } from './stock';
import {
  ALL, amount, ask, Ask, askFor, big, confirm, customer, customerOrNew, day, findOrder, ITEM, L, METHOD, methodName, name, OWNER, PERIOD, periodName, person, pn, product, saleItem, say, SPENT, STALL, supplier, today, tn, UNIT,
  type Tool, type ToolCtx, type ToolResult,
} from './toolkit';
import { biz, type Business, type Customer, type CustomerKind, type ExpenseCategory, type FruitData, type ID, type MpesaTxn, type Role, type Settings, type SoundId, type Staff } from './types';

const PICK = z.object({ price_item_id: z.string(), qty: z.number().positive().optional(), money: z.number().positive().optional(), grams: z.number().positive().optional(), batch_id: z.string().nullable().optional() });
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const phone = z.string().max(20);
const start = (d: FruitData) => biz(d).business_day_start;
const inPeriod = (d: FruitData, c: ToolCtx, p: 'today' | 'yesterday' | 'week' | 'month') => { const { from, to } = periodDays(p, today(d, c)); return (x: string) => { const k = businessDay(x, start(d)); return k >= from && k <= to; }; };
/** "me", "myself": the person speaking. */
const worker = (d: FruitData, c: ToolCtx, q: string): Staff => (/^(me|myself|mimi)$/i.test(q) ? d.staff.find((s) => s.id === c.actor.id)! : person(c, d.staff, q, (x) => [x.name], ['person', 'Mfanyakazi']));

// ── M-Pesa ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const payer = (d: FruitData, t: MpesaTxn) => payerCustomer(d, t)?.name ?? (t.payer_name || t.phone || 'M-Pesa');
/** The payment someone means: its code, the payer's name, the amount, the one just talked about, or the newest that waits. */
function payment(d: FruitData, c: ToolCtx, a: { code?: string; from?: string; amount_kes?: number }, any = false): MpesaTxn | null {
  const list = any ? [...d.mpesa_txns].reverse() : waitingPayments(d);
  if (a.code) return d.mpesa_txns.find((t) => t.provider_tx_id === a.code!.toUpperCase()) ?? null;
  const fit = list.filter((t) => (!a.amount_kes || t.amount_kes === a.amount_kes) && (!a.from || findByName([t], a.from, (x) => [payer(d, x), x.payer_name]).length));
  if (a.from || a.amount_kes) return fit[0] ?? null;
  return list.find((t) => t.provider_tx_id === c.focus?.txn) ?? list[0] ?? null;
}
/** The next payment that needs a word, asked in the same breath. */
function askNext(d: FruitData, c: ToolCtx): Pick<ToolResult, 'chips' | 'about'> & { words: string } {
  const t = waitingPayments(d).find((x) => c.now.getTime() - Date.parse(x.tx_time) < 36 * 3600_000);
  if (!t) return { words: '', about: { txn: undefined } };
  return { words: L(c, ` Next: ${kes(t.amount_kes)} from ${payer(d, t)}. What did they buy?`, ` Inayofuata: ${kes(t.amount_kes)} kutoka kwa ${payer(d, t)}. Alinunua nini?`), about: { txn: t.provider_tx_id, customer: payerCustomer(d, t)?.name }, chips: guessItems(d, t, c.lang).map((g) => ({ label: g.label, call: { tool: 'describe_payment', args: { code: t.provider_tx_id, picks: g.items } } })) };
}
const askWhat = (d: FruitData, c: ToolCtx, t: MpesaTxn): Partial<ToolResult> => ({ about: { txn: t.provider_tx_id, customer: payerCustomer(d, t)?.name }, chips: guessItems(d, t, c.lang).map((g) => ({ label: g.label, call: { tool: 'describe_payment', args: { code: t.provider_tx_id, picks: g.items } } })) });

const M_PESA: Record<string, Tool> = {
  describe_payment: { about: 'Write down what an M-Pesa payment bought. Without a code: the one just asked about, else the newest that waits. A fruit alone is enough: the number follows from the money.', who: STALL,
    schema: { code: name.optional(), from: name.optional().describe('Who paid'), amount_kes: amount.optional(), items: z.array(ITEM).max(20).optional(), picks: z.array(PICK).max(20).optional(), customer: name.optional() }, run: (d, a, c) => {
      const t = payment(d, c, a);
      if (!t) return ask(d, a.code || a.from || a.amount_kes ? L(c, 'I do not find that payment among the ones that wait.', 'Sipati malipo hayo kati ya yanayosubiri.') : L(c, 'Every M-Pesa payment already has its answer.', 'Malipo yote ya M-Pesa tayari yana majibu.'));
      if (t.status === 'matched') return ask(d, L(c, `That one is already written down: ${paidFor(d, t, 'en')}.`, `Hayo yameshaandikwa: ${paidFor(d, t, 'sw')}.`));
      const spoken = (a.items ?? []) as Array<z.infer<typeof ITEM>>;
      if (!a.picks?.length && !spoken.length) return { ...ask(d, L(c, `What did ${payer(d, t)} buy for ${kes(t.amount_kes)}?`, `${payer(d, t)} alinunua nini kwa ${kes(t.amount_kes)}?`)), ...askWhat(d, c, t) };
      // "Mangoes": as many as the money buys.
      const alone = spoken.length === 1 && spoken[0]!.qty === undefined && !spoken[0]!.unit && !spoken[0]!.grams ? boughtWith(d, product(d, c, spoken[0]!.product).id, t.amount_kes) : null;
      if (spoken.length === 1 && !alone && spoken[0]!.qty === undefined && !spoken[0]!.grams && !a.picks?.length) return ask(d, L(c, `${kes(t.amount_kes)} does not come out even on ${product(d, c, spoken[0]!.product).name_en.toLowerCase()}. How many were they, or what else was there?`, `${kes(t.amount_kes)} haigawanyiki sawa kwa ${product(d, c, spoken[0]!.product).name_sw.toLowerCase()}. Zilikuwa ngapi, au kulikuwa na nini kingine?`));
      const picks: E.SaleItem[] = a.picks?.length ? a.picks : alone ? [alone] : spoken.map((i) => saleItem(d, c, i));
      const total = sum(picks, (i) => E.priceLine(d, i).line_kes);
      const words = picks.map((i) => itemWords(d, i, c.lang)).join(', ');
      if (total !== t.amount_kes && !c.confirmed) return confirm(d, L(c, `At your prices ${words} is ${kes(total)}, and ${payer(d, t)} paid ${kes(t.amount_kes)}. Write it as ${kes(t.amount_kes)}?`, `Kwa bei zako ${words} ni ${kes(total)}, na ${payer(d, t)} amelipa ${kes(t.amount_kes)}. Niandike ${kes(t.amount_kes)}?`));
      const cu = a.customer ? customerOrNew(d, c, a.customer).id : null;
      const r = E.describePayment(d, c.actor, t.id, picks, cu);
      const next = askNext(r.data, c);
      return say(r.data, L(c, `Written down: ${payer(d, t)}, ${kes(t.amount_kes)}, ${words}.`, `Nimeandika: ${payer(d, t)}, ${kes(t.amount_kes)}, ${words}.`) + next.words, {
        card: { type: 'receipt', title: payer(d, t), rows: r.data.sale_lines.filter((l) => l.sale_id === r.sale.id).map((l, i) => ({ label: itemWords(d, picks[i]!, c.lang), value: kes(l.line_kes) })), total: kes(t.amount_kes), note: `M-Pesa ${t.provider_tx_id} · ${dayWords(businessDay(t.tx_time, start(d)), today(d, c), c.lang === 'sw')} ${hhmm(t.tx_time)}` },
        sticker: next.words ? undefined : 'paid', chips: next.chips, about: next.about, json: { code: t.provider_tx_id, amount_kes: t.amount_kes, sale_id: r.sale.id },
      });
    } },
  list_payments: { about: 'M-Pesa payments of a period: who, how much, when, the code and what each bought.', who: STALL, schema: { period: PERIOD, from: name.optional().describe('Only this payer') }, run: (d, a, c) => {
    if (c.actor.role !== 'owner' && a.period !== 'today') return { ok: false, data: d, text: L(c, 'That is for the owner only.', 'Hiyo ni ya mwenye biashara tu.') };
    const on = inPeriod(d, c, a.period);
    const list = d.mpesa_txns.filter((t) => t.status !== 'ignored' && on(t.tx_time) && (!a.from || findByName([t], a.from, (x) => [payer(d, x), x.payer_name]).length)).sort((x, y) => y.tx_time.localeCompare(x.tx_time));
    const wait = list.filter((t) => t.status === 'unmatched').length;
    const ok = list.filter((t) => t.status !== 'suspicious');
    return say(d, list.length ? L(c, `${periodName(c, a.period)}: ${plural(ok.length, 'M-Pesa payment')}, ${kes(sum(ok, (t) => t.amount_kes))}.${wait ? ` ${num(wait)} still ${wait === 1 ? 'needs' : 'need'} a word from you.` : ''}`, `${periodName(c, a.period)}: malipo ${num(ok.length)} ya M-Pesa, ${kes(sum(ok, (t) => t.amount_kes))}.${wait ? ` ${num(wait)} yanasubiri neno lako.` : ''}`) : L(c, 'No M-Pesa payment came in then.', 'Hakuna malipo ya M-Pesa kipindi hicho.'), {
      card: list.length ? { type: 'list', title: 'M-Pesa', rows: list.slice(0, 10).map((t) => ({ label: payer(d, t), sub: `${hhmm(t.tx_time)} · ${t.provider_tx_id}${paidFor(d, t, c.lang) ? ` · ${paidFor(d, t, c.lang)}` : ''}`, value: kes(t.amount_kes), tone: t.status === 'suspicious' ? 'rot' : t.status === 'unmatched' ? 'ripe' : undefined })), total: kes(sum(ok, (t) => t.amount_kes)), go: canUser({ role: c.actor.role, permissions: c.actor.permissions ?? {}, active: true }, 'reconcile') ? 'mpesa' : undefined } : undefined,
      json: list.map((t) => ({ code: t.provider_tx_id, payer: payer(d, t), amount_kes: t.amount_kes, at: t.tx_time, for: paidFor(d, t, 'en') })),
    });
  } },
  read_mpesa: { about: 'Read a pasted or shared M-Pesa message and write the payment down.', who: STALL, schema: { sms: z.string().min(10).max(4000) }, run: (d0, a, c) => {
    let d = d0; let n = 0; let bad = ''; let last: MpesaTxn | undefined;
    for (const part of (a.sms as string).split(/(?=\b[A-Z0-9]{10}\s+(?:Confirmed|Imethibitishwa))/i).filter((x: string) => x.trim())) {
      const r = parseMpesaSms(part);
      if (!r.ok) { bad = r.reason; continue; }
      const got = E.receiveMpesa(d, c.actor, r.value, 'sms');
      d = got.data; n++; last = d.mpesa_txns.find((t) => t.id === got.txn_id);
    }
    if (!last) return ask(d0, bad === 'not_incoming' ? L(c, 'That message is about money going out. I only write down what comes in.', 'Ujumbe huo ni wa pesa inayotoka. Naandika inayoingia tu.') : L(c, 'I cannot read a payment in that message. Paste the whole M-Pesa message.', 'Sioni malipo kwenye ujumbe huo. Bandika ujumbe wote wa M-Pesa.'));
    const words = L(c, `${kes(last.amount_kes)} from ${payer(d, last)}, ${last.provider_tx_id}, is written down.`, `${kes(last.amount_kes)} kutoka kwa ${payer(d, last)}, ${last.provider_tx_id}, imeandikwa.`);
    if (last.status === 'suspicious') return say(d, `${words} ${L(c, 'Something in it looks wrong: check your own M-Pesa.', 'Kuna kitu kina shaka: angalia M-Pesa yako.')}`);
    if (last.status === 'matched') return say(d, `${words} ${L(c, `It paid for: ${paidFor(d, last, 'en')}.`, `Imelipia: ${paidFor(d, last, 'sw')}.`)}`, { sticker: 'paid' });
    return say(d, `${n > 1 ? L(c, `${num(n)} payments read. `, `Malipo ${num(n)} yamesomwa. `) : ''}${words} ${L(c, 'What did they buy?', 'Alinunua nini?')}`, askWhat(d, c, last));
  } },
  reopen_payment: { about: 'A payment was put to the wrong debt, order or sale: free it and ask again.', who: OWNER, schema: { code: name }, run: (d, a, c) => {
    const t = payment(d, c, a, true);
    if (!t) return ask(d, L(c, `I do not find payment ${a.code}.`, `Simpati malipo ${a.code}.`));
    const n = E.reopenPayment(d, c.actor, t.id);
    return say(n, L(c, `All right, ${kes(t.amount_kes)} from ${payer(d, t)} is free again. What did they buy?`, `Sawa, ${kes(t.amount_kes)} kutoka kwa ${payer(d, t)} iko huru tena. Alinunua nini?`), askWhat(n, c, t));
  } },
  set_aside_payment: { about: 'A payment that is not the business\'s: keep it out of the books.', who: OWNER, schema: { code: name.optional(), from: name.optional(), amount_kes: amount.optional() }, run: (d, a, c) => {
    const t = payment(d, c, a);
    if (!t) return ask(d, L(c, 'Which payment? Give me its code or the name.', 'Malipo gani? Nipe msimbo au jina.'));
    const n = E.ignoreTxn(d, c.actor, t.id);
    const next = askNext(n, c);
    return say(n, L(c, `Set aside: ${kes(t.amount_kes)} from ${payer(d, t)}.`, `Nimeweka kando: ${kes(t.amount_kes)} kutoka kwa ${payer(d, t)}.`) + next.words, { chips: next.chips, about: next.about });
  } },
};

// ── Money and buying ───────────────────────────────────────────────────────────────────────────────────────────────
const MONEY: Record<string, Tool> = {
  close_day: { about: 'Close the day with the cash counted in the box.', who: ALL, schema: { counted_cash: z.number().int().nonnegative().max(5_000_000), opening_float: z.number().int().nonnegative().max(1_000_000).optional().describe('Change the box started with; without it, the same as last time'), staff: name.optional().describe('Whose box, when the owner closes for somebody') }, run: (d, a, c0) => {
    // The owner counts a box somebody else sold from: the cash belongs to that person's day.
    const took = (id: ID | null) => { const m = dayMoney(d, today(d, c0), id); return m.cashSales + m.cashPayments > 0 && !d.cash_sessions.some((s) => s.day === today(d, c0) && s.staff_id === id && s.status === 'closed'); };
    const others = c0.actor.role === 'owner' && !a.staff && !took(c0.actor.id) ? d.staff.filter((s) => s.id !== c0.actor.id && took(s.id)) : [];
    if (others.length > 1) return { ...ask(d, L(c0, `Whose box is it: ${others.map((s) => s.name).join(' or ')}?`, `Ni kasha la nani: ${others.map((s) => s.name).join(' au ')}?`)), chips: others.map((s) => ({ label: s.name, call: { tool: 'close_day', args: { ...a, staff: s.name } } })) };
    const whose = a.staff && c0.actor.role === 'owner' ? worker(d, c0, a.staff) : others[0];
    const c: ToolCtx = whose ? { ...c0, actor: { ...c0.actor, id: whose.id } } : c0;
    const mine = d.cash_sessions.filter((s) => s.staff_id === c.actor.id && s.status === 'closed').sort((x, y) => x.created_at.localeCompare(y.created_at));
    const last = mine[mine.length - 1];
    const float = a.opening_float ?? last?.opening_float_kes ?? 0;
    if (last?.day === today(d, c) && !c.confirmed) return confirm(d, L(c, `You already closed today. Close again with ${kes(a.counted_cash)} in the box?`, `Umeshafunga leo. Nifunge tena na ${kes(a.counted_cash)} kwenye kasha?`));
    const r = E.closeDay(d, c.actor, { opening_float: float, counted_cash: a.counted_cash, counts: [] });
    const v = r.variance;
    const money = v === 0 ? L(c, 'The cash is right.', 'Pesa iko sawa.') : L(c, `It is ${v > 0 ? 'over' : 'short'} by ${kes(Math.abs(v))}: the box should hold ${kes(a.counted_cash - v)}, with ${kes(float)} change from the start.`, `${v > 0 ? 'Imezidi' : 'Imepungua'} ${kes(Math.abs(v))}: kasha lilitarajiwa kuwa na ${kes(a.counted_cash - v)}, pamoja na chenji ya mwanzo ${kes(float)}.`);
    const plan = c.actor.role === 'owner' ? buyingPlan(r.data, addDays(today(d, c), 1)) : null;
    return say(r.data, `${whose && whose.id !== c0.actor.id ? L(c, `${whose.name}'s day is closed.`, `Siku ya ${whose.name} imefungwa.`) : L(c, 'The day is closed.', 'Siku imefungwa.')} ${money}${plan?.lines.length ? ` ${L(c, 'Tomorrow buy', 'Kesho nunua')} ${listOf(plan.lines.slice(0, 3).map((l) => `${pn(c, d.products.find((p) => p.id === l.product_id))} ${bought(d, l, c.lang)}`), c.lang)}.` : ''}`, {
      sticker: v === 0 ? 'well_done' : undefined, chips: [...(plan?.lines.length ? [{ label: L(c, 'Ring me at 4:30 to buy', 'Niamshe 4:30 ninunue'), call: { tool: 'book_event', args: { title: L(c, 'Buy fruit at the market', 'Nunua matunda sokoni'), date: addDays(today(d, c), 1), time: '04:30' } } }] : []), { label: L(c, 'Count the fruit too', 'Hesabu matunda pia'), fx: { go: 'funga' } }], json: { variance_kes: v },
    });
  } },
  price_purchase: { about: 'Add what a purchase cost, when it was written down without a price.', who: OWNER, schema: { product: name.optional(), cost_kes: amount, transport_kes: z.number().int().nonnegative().optional() }, run: (d, a, c) => {
    const f = a.product ? product(d, c, a.product) : null;
    const open = d.purchases.filter((p) => !p.priced && !p.deleted_at).reverse();
    const p = open.find((x) => d.purchase_lines.some((l) => l.purchase_id === x.id && (!f || l.product_id === f.id)));
    if (!p) return ask(d, L(c, f ? `No purchase of ${f.name_en.toLowerCase()} is waiting for a price.` : 'No purchase is waiting for a price.', 'Hakuna ununuzi unaosubiri bei.'));
    const lines = d.purchase_lines.filter((l) => l.purchase_id === p.id);
    if (lines.length > 1) return { ...ask(d, L(c, 'That purchase has several fruits. Add the price of each on the Buy page.', 'Ununuzi huo una matunda kadhaa. Weka bei ya kila moja kwenye Nunua.')), chips: [{ label: L(c, 'Open it', 'Fungua'), fx: { go: 'nunua' } }] };
    if (big(c, a.cost_kes)) return confirm(d, L(c, `Write ${kes(a.cost_kes)} as the price of that purchase?`, `Niandike ${kes(a.cost_kes)} kama bei ya ununuzi huo?`));
    const n = E.pricePurchase(d, c.actor, p.id, { [lines[0]!.id]: a.cost_kes }, { transport_kes: a.transport_kes });
    return say(n, L(c, `Written: ${pn(c, d.products.find((x) => x.id === lines[0]!.product_id))} ${bought(d, lines[0]!, 'en')}, ${kes(a.cost_kes)}.`, `Nimeandika: ${pn(c, d.products.find((x) => x.id === lines[0]!.product_id))} ${bought(d, lines[0]!, 'sw')}, ${kes(a.cost_kes)}.`));
  } },
  list_purchases: { about: 'What was bought in a period.', who: OWNER, schema: { period: PERIOD }, run: (d, a, c) => {
    const on = inPeriod(d, c, a.period);
    const ps = d.purchases.filter((p) => !p.deleted_at && on(p.bought_at));
    const rows = ps.flatMap((p) => d.purchase_lines.filter((l) => l.purchase_id === p.id).map((l) => ({ label: pn(c, d.products.find((x) => x.id === l.product_id)), sub: [bought(d, l, c.lang), d.suppliers.find((s) => s.id === p.supplier_id)?.name].filter(Boolean).join(' · '), value: p.priced ? kes(l.cost_kes) : L(c, 'no price', 'bila bei') })));
    const total = sum(ps, (p) => sum(d.purchase_lines.filter((l) => l.purchase_id === p.id), (l) => l.cost_kes) + p.transport_kes + p.fees_kes);
    return say(d, rows.length ? L(c, `${periodName(c, a.period)} you bought ${listOf(rows.slice(0, 4).map((r) => `${r.label} ${r.sub.split(' · ')[0]}`), 'en')}${rows.length > 4 ? ' and more' : ''}, ${kes(total)} with transport.`, `${periodName(c, a.period)} ulinunua ${listOf(rows.slice(0, 4).map((r) => `${r.label} ${r.sub.split(' · ')[0]}`), 'sw')}${rows.length > 4 ? ' na mengine' : ''}, ${kes(total)} pamoja na usafiri.`) : L(c, 'Nothing was bought then.', 'Hakuna kilichonunuliwa kipindi hicho.'), { card: rows.length ? { type: 'list', title: L(c, 'Bought', 'Ununuzi'), rows: rows.slice(0, 12), total: kes(total), go: 'nunua' } : undefined });
  } },
  list_expenses: { about: 'What was spent in a period, by kind.', who: OWNER, schema: { period: PERIOD }, run: (d, a, c) => {
    const on = inPeriod(d, c, a.period);
    const es = d.expenses.filter((e) => !e.deleted_at && on(`${e.incurred_on}T09:00:00Z`));
    const by = new Map<ExpenseCategory, number>();
    for (const e of es) by.set(e.category, (by.get(e.category) ?? 0) + e.amount_kes);
    const rows = [...by].sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ label: cap(L(c, ...SPENT[k])), value: kes(v) }));
    const total = sum(es, (e) => e.amount_kes);
    return say(d, rows.length ? L(c, `${periodName(c, a.period)} you spent ${kes(total)}. Most on ${rows[0]!.label.toLowerCase()}, ${rows[0]!.value}.`, `${periodName(c, a.period)} umetumia ${kes(total)}. Zaidi ni ${rows[0]!.label.toLowerCase()}, ${rows[0]!.value}.`) : L(c, 'Nothing was spent then.', 'Hakuna matumizi kipindi hicho.'), { card: rows.length ? { type: 'list', title: L(c, 'Expenses', 'Matumizi'), rows, total: kes(total), go: 'matumizi' } : undefined });
  } },
  remove_expense: { about: 'Delete an expense written by mistake: by its amount or its kind, the newest first.', who: OWNER, schema: { amount_kes: amount.optional(), category: z.string().max(20).optional() }, run: (d, a, c) => {
    const e = d.expenses.filter((x) => !x.deleted_at && (!a.amount_kes || x.amount_kes === a.amount_kes) && (!a.category || x.category === a.category)).pop();
    if (!e) return ask(d, L(c, 'I do not find that expense.', 'Sipati matumizi hayo.'));
    if (!c.confirmed) return confirm(d, L(c, `Delete the expense: ${SPENT[e.category][0]}, ${kes(e.amount_kes)}, ${dayWords(e.incurred_on, today(d, c))}?`, `Nifute matumizi: ${SPENT[e.category][1]}, ${kes(e.amount_kes)}, ${dayWords(e.incurred_on, today(d, c), true)}?`));
    return say(E.deleteExpense(d, c.actor, e.id), L(c, 'Deleted.', 'Yamefutwa.'));
  } },
  add_supplier: { about: 'Add a supplier.', who: OWNER, schema: { name, phone: phone.optional(), market: z.string().max(80).optional() }, run: (d, a, c) => {
    if (findByName(d.suppliers, a.name, (s) => [s.name]).some((s) => s.name.toLowerCase() === a.name.toLowerCase())) return ask(d, L(c, `${a.name} is already in your suppliers.`, `${a.name} tayari yuko kwenye wasambazaji.`));
    return say(E.saveSupplier(d, c.actor, { name: a.name, phone: a.phone ?? '', market: a.market ?? '' }).data, L(c, `Added ${a.name} to your suppliers.`, `Nimemwongeza ${a.name} kwenye wasambazaji.`), { about: { supplier: a.name } });
  } },
  message_supplier: { about: 'Write a supplier a WhatsApp message; without words, the buying list of a day.', who: OWNER, schema: { supplier: name, message: z.string().max(900).optional(), date: day.optional() }, run: (d, a, c) => {
    const s = supplier(d, c, a.supplier);
    if (!s.phone) return ask(d, L(c, `${s.name} has no phone number yet. What is it?`, `${s.name} hana nambari ya simu bado. Ni ipi?`));
    const on = a.date ?? addDays(today(d, c), 1);
    const plan = buyingPlan(d, on);
    if (!a.message && !plan.lines.length) return ask(d, L(c, 'There is nothing to buy for that day.', 'Hakuna cha kununua siku hiyo.'));
    const body = a.message ?? L(c, `Hello ${s.name}, ${biz(d).name} here. For ${dayWords(on, today(d, c))} please keep: ${plan.lines.map((l) => `${pn(c, d.products.find((p) => p.id === l.product_id))} ${bought(d, l, 'en')}`).join(', ')}. Thank you.`, `Habari ${s.name}, ni ${biz(d).name}. Kwa ${dayWords(on, today(d, c), true)} tafadhali niwekee: ${plan.lines.map((l) => `${pn(c, d.products.find((p) => p.id === l.product_id))} ${bought(d, l, 'sw')}`).join(', ')}. Asante.`);
    return say(d, L(c, `The message to ${s.name} is ready. Press send in WhatsApp.`, `Ujumbe kwa ${s.name} uko tayari. Bonyeza tuma kwenye WhatsApp.`), { chips: [{ label: L(c, 'Open WhatsApp', 'Fungua WhatsApp'), fx: { wa: { to: s.phone, body } } }], card: { type: 'list', title: s.name, rows: [{ label: body }] } });
  } },
  assign_order: { about: 'Give an order to a rider.', who: STALL, schema: { code: name, staff: name }, run: (d, a, c) => {
    const o = findOrder(d, c, a.code);
    const s = worker(d, c, a.staff);
    if (o.pickup) return ask(d, L(c, `Order ${o.code} is picked up at the stall, so it needs no rider.`, `Oda ${o.code} inachukuliwa dukani, haihitaji dereva.`));
    return say(E.assignRider(d, c.actor, o.id, s.id), L(c, `Order ${o.code} goes with ${s.name}.`, `Oda ${o.code} inapelekwa na ${s.name}.`), { about: { order: o.code } });
  } },
  mark_down_all: { about: 'Lower the price of everything that must sell today, as the app advises.', who: OWNER, schema: {}, run: (d, _a, c) => {
    const list = sellToday(d, today(d, c)).filter((s) => s.advice && !s.batch.markdown_unit_kes_milli);
    if (!list.length) return say(d, L(c, 'Nothing needs a lower price now.', 'Hakuna kinachohitaji bei ya chini sasa.'), { sticker: 'fresh' });
    const words: string[] = [];
    let n = d;
    for (const s of list) {
      try { n = E.markDown(n, c.actor, s.batch.id, s.advice!.unit_milli, true); } catch { continue; }
      const p = d.products.find((x) => x.id === s.batch.product_id);
      const t = n.price_items.filter((i) => i.active && i.product_id === s.batch.product_id).map((i) => ({ i, l: lowered(n, i) })).find((x) => x.l);
      words.push(t?.l ? `${tn(n, c, t.i)} ${kes(t.l.price)}` : pn(c, p));
    }
    return n === d ? say(d, L(c, 'Their prices are already as low as they should go.', 'Bei zake tayari ziko chini vya kutosha.')) : say(n, L(c, `Lowered: ${words.join(', ')}.`, `Nimepunguza: ${words.join(', ')}.`));
  } },
};

// ── Customers and gifts ────────────────────────────────────────────────────────────────────────────────────────────
const LEVEL: Record<CustomerFacts['level'], [string, string]> = { new: ['new', 'mpya'], regular: ['regular', 'wa kawaida'], favourite: ['favourite', 'mpendwa'], star: ['star customer', 'nyota'] };
export const levelName = (l: CustomerFacts['level'], lang: 'en' | 'sw') => LEVEL[l][lang === 'sw' ? 1 : 0];
const factsOf = (d: FruitData, c: ToolCtx, cu: Customer) => customerFacts(d, today(d, c)).find((f) => f.customer.id === cu.id)!;
const usualWords = (d: FruitData, c: ToolCtx, f: CustomerFacts) => f.usual.slice(0, 2).map((u) => { const t = d.price_items.find((i) => i.id === u.price_item_id); return t ? itemWords(d, { price_item_id: t.id, ...(u.grams ? { grams: u.grams } : { qty: u.qty }) }, c.lang) : u.label; });
const notesOn = (d: FruitData, id: ID) => d.memories.filter((m) => !m.deleted_at && m.about_id === id).map((m) => m.text);
const KINDS = ['walk_in', 'regular', 'office', 'hotel', 'school', 'event', 'reseller'] as const satisfies readonly CustomerKind[];

const PEOPLE: Record<string, Tool> = {
  customer_story: { about: 'Everything about a customer: visits, what they usually take, what they spent, what they owe, the next gift, and what I was asked to remember.', who: STALL, schema: { customer: name }, run: (d, a, c) => {
    const cu = customer(d, c, a.customer);
    const f = factsOf(d, c, cu);
    const owes = balances(d.credit_ledger).get(cu.id) ?? 0;
    const usual = usualWords(d, c, f);
    const notes = notesOn(d, cu.id);
    const rule = rewardRule(d);
    return say(d, [
      f.visits ? L(c, `${cu.name} came on ${plural(f.visits_30, 'day')} in the last 30, the last time ${dayWords(f.last_on!, today(d, c))}.`, `${cu.name} alikuja siku ${num(f.visits_30)} kati ya 30 zilizopita, mara ya mwisho ${dayWords(f.last_on!, today(d, c), true)}.`) : L(c, `${cu.name} has not bought anything under their name yet.`, `${cu.name} bado hajanunua kwa jina lake.`),
      usual.length && L(c, `Usually takes ${listOf(usual, 'en')}.`, `Hununua ${listOf(usual, 'sw')}.`), owes > 0 && L(c, `Owes ${kes(owes)}.`, `Anadaiwa ${kes(owes)}.`),
      f.ready ? L(c, `Has earned ${rule.gift}.`, `Amestahili zawadi: ${giftName(rule.gift, 'sw')}.`) : f.visits > 0 && rule.on && L(c, `${plural(f.to_go, 'more visit')} until the gift.`, `Bado ziara ${num(f.to_go)} apate zawadi.`), notes.length && L(c, `You told me: ${notes.join('; ')}.`, `Uliniambia: ${notes.join('; ')}.`),
    ].filter(Boolean).join(' '), {
      about: { customer: cu.name }, chips: [...(f.ready ? [{ label: L(c, 'Give the gift', 'Mpe zawadi'), call: { tool: 'give_reward', args: { customer: cu.name } } }] : []), ...(owes > 0 && c.actor.role === 'owner' ? [{ label: L(c, 'Remind them', 'Mkumbushe'), call: { tool: 'draft_reminders', args: { customers: [cu.name] } } }] : [])],
      card: { type: 'stats', title: cu.name, rows: [{ label: L(c, 'Visits, 30 days', 'Ziara, siku 30'), value: num(f.visits_30) }, { label: L(c, 'Spent, 30 days', 'Ametumia, siku 30'), value: kes(f.spent_30) }, { label: L(c, 'Owes', 'Anadaiwa'), value: kes(owes), tone: owes > 0 ? 'rot' : undefined }, { label: L(c, 'Kind', 'Aina'), value: cap(levelName(f.level, c.lang)) }], go: 'wateja' },
      json: { name: cu.name, visits_30: f.visits_30, spent_30: f.spent_30, owes_kes: owes, usual, notes },
    });
  } },
  top_customers: { about: 'The customers who come most and spend most, and who has earned a gift.', who: STALL, schema: {}, run: (d, _a, c) => {
    const list = customerFacts(d, today(d, c)).filter((f) => f.visits_30 > 0).slice(0, 8);
    const ready = list.filter((f) => f.ready);
    return say(d, list.length ? L(c, `Your best customers: ${listOf(list.slice(0, 3).map((f) => `${f.customer.name}, ${plural(f.visits_30, 'visit')}`), 'en')}.${ready.length ? ` ${listOf(ready.slice(0, 3).map((f) => f.customer.name), 'en')} ${ready.length === 1 ? 'has' : 'have'} earned a gift.` : ''}`, `Wateja wako bora: ${listOf(list.slice(0, 3).map((f) => `${f.customer.name}, ziara ${num(f.visits_30)}`), 'sw')}.${ready.length ? ` ${listOf(ready.slice(0, 3).map((f) => f.customer.name), 'sw')} ${ready.length === 1 ? 'amestahili' : 'wamestahili'} zawadi.` : ''}`) : L(c, 'Nobody has bought under their own name in the last 30 days.', 'Hakuna aliyenunua kwa jina lake siku 30 zilizopita.'), {
      card: list.length ? { type: 'list', title: L(c, 'Best customers', 'Wateja bora'), rows: list.map((f) => ({ label: f.customer.name, sub: `${L(c, plural(f.visits_30, 'visit'), `ziara ${num(f.visits_30)}`)} · ${levelName(f.level, c.lang)}`, value: kes(f.spent_30), tone: f.ready ? 'leaf' : undefined })), go: 'wateja' } : undefined,
      chips: ready.slice(0, 2).map((f) => ({ label: L(c, `Give ${firstName(f.customer.name)} the gift`, `Mpe ${f.customer.name} zawadi`), call: { tool: 'give_reward', args: { customer: f.customer.name } } })), json: list.map((f) => ({ name: f.customer.name, visits_30: f.visits_30, spent_30: f.spent_30, gift_ready: f.ready })),
    });
  } },
  edit_customer: { about: 'Change a customer: phone, nickname, place, landmark, credit limit, favourite, birthday (MM-DD) or kind.', who: STALL, schema: { customer: name, new_name: name.optional(), phone: phone.optional(), nickname: name.optional(), place: name.optional(), landmark: name.optional(), credit_limit_kes: z.number().int().nonnegative().max(5_000_000).optional(), favourite: z.boolean().optional(), birthday: z.string().regex(/^\d{2}-\d{2}$/).optional(), kind: z.enum(KINDS).optional() }, run: (d, a, c) => {
    const cu = customer(d, c, a.customer);
    const n = E.saveCustomer(d, c.actor, { id: cu.id, name: a.new_name, phone: a.phone, nickname: a.nickname, location_text: a.place, landmark: a.landmark, credit_limit_kes: a.credit_limit_kes, favourite: a.favourite, birthday: a.birthday, kind: a.kind }).data;
    const who = a.new_name ?? cu.name;
    const what = [a.new_name && L(c, `is now ${a.new_name}`, `sasa ni ${a.new_name}`), a.phone && L(c, `has the phone ${tidyPhone(a.phone)}`, `simu ni ${tidyPhone(a.phone)}`), a.nickname && L(c, `is also called ${a.nickname}`, `pia huitwa ${a.nickname}`), (a.place || a.landmark) && L(c, `is at ${a.place ?? a.landmark}`, `yuko ${a.place ?? a.landmark}`), a.credit_limit_kes !== undefined && L(c, `may owe up to ${kes(a.credit_limit_kes)}`, `anaweza kukopa hadi ${kes(a.credit_limit_kes)}`), a.favourite !== undefined && (a.favourite ? L(c, 'is a favourite now', 'sasa ni mpendwa') : L(c, 'is no longer a favourite', 'si mpendwa tena')), a.birthday && L(c, `has a birthday on ${Number(a.birthday.slice(3))}/${Number(a.birthday.slice(0, 2))}`, `alizaliwa ${Number(a.birthday.slice(3))}/${Number(a.birthday.slice(0, 2))}`), a.kind && L(c, `is saved as ${a.kind.replace('_', ' ')}`, `ameandikwa kama ${a.kind.replace('_', ' ')}`)].filter(Boolean) as string[];
    return what.length ? say(n, `${who} ${listOf(what, c.lang)}.`, { about: { customer: who }, sticker: a.favourite ? 'thank_you' : undefined }) : ask(d, L(c, `What should I change for ${cu.name}?`, `Nibadilishe nini kwa ${cu.name}?`));
  } },
  give_reward: { about: 'Give a customer the gift for coming back (or another gift).', who: STALL, schema: { customer: name, gift: z.string().max(120).optional() }, run: (d, a, c) => {
    const cu = customer(d, c, a.customer);
    const f = factsOf(d, c, cu);
    const rule = rewardRule(d);
    const gift = a.gift ?? giftName(rule.gift, c.lang);
    if (!f.ready && !a.gift && !c.confirmed) return confirm(d, L(c, `${cu.name} has ${plural(f.to_go, 'visit')} to go. Give ${gift} now anyway?`, `${cu.name} amebakisha ziara ${num(f.to_go)}. Nimpe zawadi (${gift}) sasa hata hivyo?`));
    const t = findByName(d.price_items.filter((i) => i.active && ['cup', 'juice', 'piece'].includes(i.kind)), (a.gift ?? rule.gift).replace(/\b(a|an|one|free|gift|zawadi|moja)\b/gi, ' '), (i) => { const p = d.products.find((x) => x.id === i.product_id); return [i.label, p?.name_en ?? '', p?.name_sw ?? '']; })[0];
    const n = E.giveReward(d, c.actor, { customer_id: cu.id, gift, visits: f.since_gift, price_item_id: t?.id });
    return say(n, L(c, `${cu.name} gets ${gift}. Say thank you from me too.`, `${cu.name} anapata zawadi: ${gift}. Mpe asante kutoka kwangu pia.`), { sticker: 'thank_you', about: { customer: cu.name }, chips: cu.phone ? [{ label: L(c, 'Thank them on WhatsApp', 'Mshukuru kwa WhatsApp'), call: { tool: 'message_customer', args: { customer: cu.name, message: L(c, `Hello ${firstName(cu.name)}, thank you for always coming to ${biz(d).name}! Enjoy ${gift}, from us.`, `Habari ${firstName(cu.name)}, asante kwa kuja ${biz(d).name} kila mara! Furahia zawadi yako (${gift}).`) } } }] : [] });
  } },
  message_customer: { about: 'Write a customer a WhatsApp message, or the same one to all favourites or everyone with a phone. The owner presses send.', who: OWNER, schema: { customer: name.describe('A name, "favourites" or "everyone"'), message: z.string().trim().min(2).max(900) }, run: (d, a, c) => {
    const many = /^(all|every(one|body)|customers|wote|wateja( wote)?|favou?rites?|wapendwa)$/i.test(a.customer);
    const to = many ? (/^(fav|wapendwa)/i.test(a.customer) ? customerFacts(d, today(d, c)).filter((f) => ['favourite', 'star'].includes(f.level)).map((f) => f.customer) : d.customers).filter((x) => x.phone) : [customer(d, c, a.customer)];
    if (!to.length || !to[0]!.phone) return ask(d, many ? L(c, 'Nobody there has a phone number yet.', 'Hakuna mwenye nambari ya simu.') : L(c, `${to[0]!.name} has no phone number yet. What is it?`, `${to[0]!.name} hana nambari ya simu bado. Ni ipi?`));
    if (to.length > 5 && !c.confirmed) return confirm(d, L(c, `Write this to ${plural(to.length, 'customer')}? You send each one in Messages.`, `Niwaandikie wateja ${num(to.length)}? Unatuma kila mmoja kwenye Ujumbe.`));
    const body = cap(a.message);
    const n = to.reduce((x, y) => E.draftMessage(x, c.actor, { to_phone: y.phone, body, purpose: 'broadcast', customer_id: y.id }), d);
    const one = to.length === 1 ? to[0]! : null;
    return say(n, one ? L(c, `The message to ${one.name} is ready. Press send in WhatsApp.`, `Ujumbe kwa ${one.name} uko tayari. Bonyeza tuma kwenye WhatsApp.`) : L(c, `${plural(to.length, 'message')} ready in Messages. Send each with one press.`, `Ujumbe ${num(to.length)} uko tayari kwenye Ujumbe. Tuma kila mmoja kwa kubonyeza mara moja.`), {
      card: { type: 'list', title: one?.name ?? L(c, 'Message', 'Ujumbe'), rows: [{ label: body }] }, about: one ? { customer: one.name } : undefined,
      chips: one ? [{ label: L(c, 'Open WhatsApp', 'Fungua WhatsApp'), fx: { wa: { to: one.phone, body, id: n.outbox[n.outbox.length - 1]!.id } } }] : [{ label: L(c, 'Open Messages', 'Fungua Ujumbe'), fx: { go: 'outbox' } }],
    });
  } },
  list_messages: { about: 'Messages that are written and wait to be sent.', who: OWNER, schema: {}, run: (d, _a, c) => {
    const list = d.outbox.filter((o) => !o.deleted_at && (o.status === 'draft' || o.status === 'approved'));
    const who = (id: ID | null) => d.customers.find((x) => x.id === id)?.name ?? '';
    const f = list[0];
    return say(d, f ? L(c, `${plural(list.length, 'message')} ${list.length === 1 ? 'waits' : 'wait'}. The first is to ${who(f.customer_id) || f.to_phone}.`, `Ujumbe ${num(list.length)} unasubiri. Wa kwanza ni kwa ${who(f.customer_id) || f.to_phone}.`) : L(c, 'No message is waiting.', 'Hakuna ujumbe unaosubiri.'), { card: f ? { type: 'list', title: L(c, 'Messages', 'Ujumbe'), rows: list.slice(0, 8).map((o) => ({ label: who(o.customer_id) || o.to_phone, sub: o.body.slice(0, 60) })), go: 'outbox' } : undefined, chips: f?.to_phone ? [{ label: L(c, `Send to ${firstName(who(f.customer_id)) || f.to_phone}`, `Tuma kwa ${who(f.customer_id) || f.to_phone}`), fx: { wa: { to: f.to_phone, body: f.body, id: f.id } } }] : [] });
  } },
  drop_messages: { about: 'Throw away the messages that wait to be sent (all, or one customer\'s).', who: OWNER, schema: { customer: name.optional() }, run: (d, a, c) => {
    const cu = a.customer ? customer(d, c, a.customer) : null;
    const list = d.outbox.filter((o) => !o.deleted_at && o.status === 'draft' && (!cu || o.customer_id === cu.id));
    if (!list.length) return say(d, L(c, 'No message is waiting.', 'Hakuna ujumbe unaosubiri.'));
    if (!c.confirmed) return confirm(d, L(c, `Throw away ${plural(list.length, 'message')}?`, `Nitupe ujumbe ${num(list.length)}?`));
    return say(list.reduce((x, o) => E.setMessage(x, c.actor, o.id, 'dropped'), d), L(c, 'Thrown away.', 'Umetupwa.'));
  } },
  sell_usual: { about: 'Sell a customer what they usually take.', who: STALL, schema: { customer: name, method: METHOD }, run: (d, a, c) => {
    const cu = customer(d, c, a.customer);
    const f = factsOf(d, c, cu);
    const top = f.usual.filter((u, i) => (i === 0 || u.times >= f.usual[0]!.times * 0.7) && d.price_items.some((x) => x.id === u.price_item_id && x.active)).slice(0, 2);
    if (!top.length) return ask(d, L(c, `I do not know what ${cu.name} usually takes yet. What was it this time?`, `Bado sijui ${cu.name} hununua nini. Leo amechukua nini?`));
    const items: E.SaleItem[] = top.map((u) => ({ price_item_id: u.price_item_id, ...(u.grams ? { grams: u.grams } : { qty: u.qty }) }));
    const total = sum(items, (i) => E.priceLine(d, i).line_kes);
    const words = items.map((i) => itemWords(d, i, c.lang)).join(', ');
    if (!c.confirmed) return confirm(d, L(c, `${cu.name}'s usual: ${words}, ${kes(total)}, ${methodName(c, a.method)}. Write it?`, `Kawaida ya ${cu.name}: ${words}, ${kes(total)}, ${methodName(c, a.method)}. Niandike?`));
    const r = E.recordSale(d, c.actor, { items, method: a.method, customer_id: cu.id, allowOverLimit: true });
    return say(r.data, L(c, `Recorded: ${words}, ${kes(total)}, ${cu.name}.`, `Nimeandika: ${words}, ${kes(total)}, ${cu.name}.`), { sticker: 'sold', about: { customer: cu.name } });
  } },
  set_rewards: { about: 'The gift customers earn: after how many visits, and what it is; or switch gifts off.', who: OWNER, schema: { every: z.number().int().min(2).max(200).optional(), gift: z.string().trim().min(2).max(80).optional(), on: z.boolean().optional() }, run: (d, a, c) => {
    const r = { ...rewardRule(d), ...(a.every ? { every: a.every } : {}), ...(a.gift ? { gift: a.gift } : {}), on: a.on ?? true };
    return say(E.saveBusiness(d, c.actor, { settings: { ...biz(d).settings, rewards: r } }), r.on ? L(c, `From now on ${plural(r.every, 'visit')} earn ${r.gift}. I tell you when someone gets there.`, `Kuanzia sasa ziara ${num(r.every)} zinapata zawadi: ${r.gift}. Nitakuambia mtu akifika.`) : L(c, 'Gifts are off.', 'Zawadi zimezimwa.'));
  } },
};

// ── The staff ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const MAY: Record<Action, [string, string]> = {
  sell: ['sell', 'kuuza'], close_own: ['close their day', 'kufunga siku yake'], stock: ['see the stock', 'kuona stoo'], buy: ['write down what is bought', 'kuandika ununuzi'], spoil: ['write down spoiled fruit', 'kuandika yaliyooza'], count: ['count the stock', 'kuhesabu stoo'], cups: ['make cups and juice', 'kutengeneza vikombe na juisi'],
  orders: ['see and make orders', 'kuona na kuandika oda'], orders_own: ['see their own deliveries', 'kuona oda zake'], assign: ['give orders to a rider', 'kumpa dereva oda'], customers: ['see customers', 'kuona wateja'], debt_record: ['sell on credit', 'kuuza kwa deni'], debt_pay: ['take debt payments', 'kupokea malipo ya deni'], see_money: ["see the day's money", 'kuona pesa ya siku'],
  void: ['void sales', 'kufuta mauzo'], markdown: ['lower prices', 'kupunguza bei'], reminders: ['send reminders', 'kutuma vikumbusho'], see_profit: ['see profit', 'kuona faida'], see_costs: ['see costs', 'kuona gharama'], suppliers: ['see suppliers', 'kuona wasambazaji'], expenses: ['see expenses', 'kuona matumizi'], reconcile: ['handle M-Pesa', 'kushughulikia M-Pesa'], reports: ['see reports', 'kuona ripoti'], compliance: ['handle licences', 'kushughulikia leseni'], prices: ['change prices', 'kubadilisha bei'], settings: ['change settings', 'kubadilisha mipangilio'], staff_admin: ['manage staff', 'kusimamia wafanyakazi'],
};
const SWITCHES = ACTION_GROUPS.flatMap((g) => g.actions);
const ROLE: Record<Role, [string, string]> = { owner: ['owner', 'mmiliki'], seller: ['seller', 'muuzaji'], delivery: ['rider', 'dereva'] };
const mayList = (s: Staff, c: ToolCtx) => listOf(allowedActions(s).map((x) => L(c, ...MAY[x])), c.lang);

const TEAM: Record<string, Tool> = {
  list_staff: { about: 'The people who work here and what each may do.', who: OWNER, schema: { staff: name.optional() }, run: (d, a, c) => {
    const s = a.staff ? worker(d, c, a.staff) : null;
    if (s) return say(d, s.role === 'owner' ? L(c, `${s.name} is the owner and may do everything.`, `${s.name} ni mmiliki na anaweza kufanya kila kitu.`) : !s.active ? L(c, `${s.name} is switched off.`, `${s.name} amezimwa.`) : allowedActions(s).length ? L(c, `${s.name}, ${ROLE[s.role][0]}, may ${mayList(s, c)}.`, `${s.name}, ${ROLE[s.role][1]}, anaweza ${mayList(s, c)}.`) : L(c, `${s.name} may do nothing right now.`, `${s.name} hawezi kufanya chochote sasa.`), { about: { staff: s.name }, card: { type: 'list', title: s.name, rows: SWITCHES.map((x) => ({ label: cap(L(c, ...MAY[x])), value: canUser(s, x) ? L(c, 'Yes', 'Ndiyo') : L(c, 'No', 'Hapana'), tone: canUser(s, x) ? 'leaf' as const : 'dim' as const })), go: 'wafanyakazi' } });
    return say(d, L(c, `${plural(d.staff.filter((x) => x.active).length, 'person', 'people')} work here: ${listOf(d.staff.filter((x) => x.active).map((x) => `${x.name} (${ROLE[x.role][0]})`), 'en')}.`, `Watu ${num(d.staff.filter((x) => x.active).length)} wanafanya kazi hapa: ${listOf(d.staff.filter((x) => x.active).map((x) => `${x.name} (${ROLE[x.role][1]})`), 'sw')}.`), { card: { type: 'list', title: L(c, 'Staff', 'Wafanyakazi'), rows: d.staff.map((x) => ({ label: x.name, sub: L(c, ...ROLE[x.role]), value: !x.active ? L(c, 'Off', 'Amezimwa') : x.role === 'owner' ? L(c, 'Everything', 'Kila kitu') : `${allowedActions(x).length}/${SWITCHES.length}` })), go: 'wafanyakazi' } });
  } },
  add_staff: { about: 'Add a person who works here. They need a 4-digit PIN to come in.', who: OWNER, schema: { name, role: z.enum(['seller', 'delivery']).default('seller'), phone: phone.optional(), pin: z.string().regex(/^\d{4}$/).optional() }, run: (d, a, c) => {
    if (d.staff.some((s) => s.name.toLowerCase() === a.name.toLowerCase())) return ask(d, L(c, `${a.name} already works here.`, `${a.name} tayari anafanya kazi hapa.`));
    if (!a.pin) return { ...ask(d, L(c, `Which 4-digit PIN should ${a.name} use?`, `${a.name} atumie PIN gani ya tarakimu 4?`)), next: { tool: 'add_staff', args: { name: a.name, role: a.role, phone: a.phone }, field: 'pin' } };
    const r = E.saveStaff(d, c.actor, { name: a.name, role: a.role, phone: a.phone ?? '' });
    const s = r.data.staff.find((x) => x.id === r.id)!;
    return say(r.data, L(c, `${a.name} is added as a ${ROLE[a.role as Role][0]}, PIN ${a.pin}. They may ${mayList(s, c)}.`, `${a.name} ameongezwa kama ${ROLE[a.role as Role][1]}, PIN ${a.pin}. Anaweza ${mayList(s, c)}.`), { fx: { pin: { staff_id: r.id, pin: a.pin } }, about: { staff: a.name } });
  } },
  set_permission: { about: 'Allow a person something, or stop them: sell, sell on credit, see the money, orders, stock and so on.', who: OWNER, schema: { staff: name, actions: z.array(z.string()).min(1).max(SWITCHES.length).describe(`Any of: ${SWITCHES.join(', ')}, or "all"`), allow: z.boolean() }, run: (d, a, c) => {
    const s = worker(d, c, a.staff);
    if (s.role === 'owner') return ask(d, L(c, `${s.name} is an owner, and an owner may do everything.`, `${s.name} ni mmiliki, na mmiliki anaweza kufanya kila kitu.`));
    const want: Action[] = a.actions.includes('all') ? SWITCHES : a.actions as Action[];
    const locked = want.filter((x) => OWNER_ONLY.has(x));
    const list = want.filter((x) => SWITCHES.includes(x));
    if (!list.length) return a.allow || !locked.length ? ask(d, locked.length ? L(c, `No: only an owner can ${listOf(locked.map((x) => MAY[x][0]), 'en')}. That stays with you.`, `Hapana: ni mmiliki tu anayeweza ${listOf(locked.map((x) => MAY[x][1]), 'sw')}. Hiyo inabaki kwako.`) : L(c, `What may ${s.name} do, or not?`, `${s.name} aweze au asiweze nini?`)) : say(d, L(c, `${s.name} already cannot ${listOf(locked.map((x) => MAY[x][0]), 'en')}: only you can.`, `${s.name} tayari hawezi ${listOf(locked.map((x) => MAY[x][1]), 'sw')}: ni wewe tu.`));
    const permissions = { ...s.permissions };
    for (const x of list) { if (a.allow === roleCan(s.role, x)) delete permissions[x]; else permissions[x] = a.allow; }
    const n = E.saveStaff(d, c.actor, { id: s.id, permissions }).data;
    const what = listOf(list.map((x) => L(c, ...MAY[x])), c.lang);
    return say(n, a.allow ? L(c, `${s.name} may now ${what}.`, `${s.name} sasa anaweza ${what}.`) : L(c, `${s.name} can no longer ${what}.`, `${s.name} hawezi tena ${what}.`), { about: { staff: s.name }, card: { type: 'list', title: s.name, rows: SWITCHES.map((x) => ({ label: cap(L(c, ...MAY[x])), value: canUser({ ...s, permissions }, x) ? L(c, 'Yes', 'Ndiyo') : L(c, 'No', 'Hapana'), tone: canUser({ ...s, permissions }, x) ? 'leaf' as const : 'dim' as const })), go: 'wafanyakazi' } });
  } },
  set_staff: { about: 'Switch a person off or on, or change their role or phone.', who: OWNER, schema: { staff: name, active: z.boolean().optional(), role: z.enum(['owner', 'seller', 'delivery']).optional(), phone: phone.optional() }, run: (d, a, c) => {
    const s = worker(d, c, a.staff);
    if (s.id === c.actor.id && (a.active === false || (a.role && a.role !== 'owner'))) return ask(d, L(c, 'You cannot switch yourself off.', 'Huwezi kujizima mwenyewe.'));
    if ((a.active === false || a.role === 'owner') && !c.confirmed) return confirm(d, a.role === 'owner' ? L(c, `Make ${s.name} an owner? They will see everything: costs, profit, all the money.`, `Nimfanye ${s.name} mmiliki? Ataona kila kitu: gharama, faida na pesa zote.`) : L(c, `Switch ${s.name} off? They cannot come in any more, and their work stays in the books.`, `Nimzime ${s.name}? Hataweza kuingia tena, na kazi yake inabaki kwenye kitabu.`));
    const n = E.saveStaff(d, c.actor, { id: s.id, active: a.active, role: a.role, phone: a.phone, ...(a.role && a.role !== s.role ? { permissions: {} } : {}) }).data;
    return say(n, [a.active === false && L(c, `${s.name} is switched off.`, `${s.name} amezimwa.`), a.active && L(c, `${s.name} is on again.`, `${s.name} amewashwa tena.`), a.role && L(c, `${s.name} is now ${a.role === 'owner' ? 'an' : 'a'} ${ROLE[a.role as Role][0]}.`, `${s.name} sasa ni ${ROLE[a.role as Role][1]}.`), a.phone && L(c, `${s.name}'s phone is ${tidyPhone(a.phone)}.`, `Simu ya ${s.name} ni ${tidyPhone(a.phone)}.`)].filter(Boolean).join(' ') || L(c, 'Nothing changed.', 'Hakuna kilichobadilika.'), { about: { staff: s.name } });
  } },
  set_pin: { about: 'Give a person a new 4-digit PIN.', who: OWNER, schema: { staff: name, pin: z.string().regex(/^\d{4}$/).optional() }, run: (d, a, c) => {
    const s = worker(d, c, a.staff);
    if (!a.pin) return { ...ask(d, L(c, `Which 4-digit PIN should ${s.name} use?`, `${s.name} atumie PIN gani ya tarakimu 4?`)), next: { tool: 'set_pin', args: { staff: s.name }, field: 'pin' } };
    return say(d, L(c, `${s.name}'s new PIN is ${a.pin}.`, `PIN mpya ya ${s.name} ni ${a.pin}.`), { fx: { pin: { staff_id: s.id, pin: a.pin } }, about: { staff: s.name } });
  } },
  staff_sales: { about: 'Who sold how much in a period.', who: OWNER, schema: { period: PERIOD, staff: name.optional() }, run: (d, a, c) => {
    const { from, to } = periodDays(a.period, today(d, c));
    const list = d.staff.map((s) => ({ s, r: report({ ...d, sales: d.sales.filter((x) => x.staff_id === s.id) }, from, to) })).filter((x) => x.r.revenue > 0).sort((x, y) => y.r.revenue - x.r.revenue);
    const one = a.staff ? worker(d, c, a.staff) : null;
    if (one) { const x = list.find((y) => y.s.id === one.id); return say(d, L(c, `${periodName(c, a.period)} ${one.name} sold ${kes(x?.r.revenue ?? 0)} in ${plural(x?.r.count ?? 0, 'sale')}.`, `${periodName(c, a.period)} ${one.name} ameuza ${kes(x?.r.revenue ?? 0)}, mauzo ${num(x?.r.count ?? 0)}.`), { about: { staff: one.name } }); }
    return say(d, list.length ? L(c, `${periodName(c, a.period)} ${list[0]!.s.name} sold the most: ${kes(list[0]!.r.revenue)}.`, `${periodName(c, a.period)} ${list[0]!.s.name} ameuza zaidi: ${kes(list[0]!.r.revenue)}.`) : L(c, 'There are no sales in that time.', 'Hakuna mauzo kipindi hicho.'), { card: list.length ? { type: 'list', title: L(c, 'Sales by person', 'Mauzo kwa mtu'), rows: list.map((x) => ({ label: x.s.name, sub: L(c, plural(x.r.count, 'sale'), `mauzo ${num(x.r.count)}`), value: kes(x.r.revenue) })), go: 'ripoti' } : undefined });
  } },
};

// ── Settings ───────────────────────────────────────────────────────────────────────────────────────────────────────
type Num = 'cash_tolerance_kes' | 'shrink_tolerance_pct' | 'markdown_step_pct' | 'plan_buffer_pct' | 'target_margin_pct' | 'supplier_limit_kes';
const NUMBERS: Record<Num, [string, string, 'kes' | 'pct']> = {
  cash_tolerance_kes: ['The cash may differ by', 'Pesa inaweza kutofautiana kwa', 'kes'], shrink_tolerance_pct: ['Missing fruit is allowed up to', 'Matunda yanayopotea yanaruhusiwa hadi', 'pct'], markdown_step_pct: ['Each lower price comes down by', 'Kila punguzo ni', 'pct'],
  plan_buffer_pct: ['The buying list adds', 'Orodha ya kununua inaongeza', 'pct'], target_margin_pct: ['Your target margin is', 'Lengo la faida ni', 'pct'], supplier_limit_kes: ['I warn you when you owe a supplier more than', 'Nakuonya ukidaiwa na msambazaji zaidi ya', 'kes'],
};
const SETTINGS: Record<string, Tool> = {
  set_business: { about: 'Change the business: opening hours, the till, paybill or pochi number, its name, phone or place.', who: OWNER, schema: { open: TIME.optional(), close: TIME.optional(), till: z.string().regex(/^\d{5,8}$/).optional(), paybill: z.string().regex(/^\d{5,8}$/).optional(), pochi: phone.optional(), name: name.optional(), phone: phone.optional(), place: name.optional(), stall_no: z.string().max(20).optional() }, run: (d, a, c) => {
    const b = biz(d);
    const p: Partial<Business> = { ...(a.open || a.close ? { opening_hours: { open: a.open ?? b.opening_hours.open, close: a.close ?? b.opening_hours.close } } : {}), ...(a.till ? { mpesa_mode: 'till', till_number: a.till } : a.paybill ? { mpesa_mode: 'paybill', paybill: a.paybill } : a.pochi ? { mpesa_mode: 'pochi', pochi_phone: tidyPhone(a.pochi) } : {}), ...(a.name ? { name: a.name } : {}), ...(a.phone ? { phone: a.phone } : {}), ...(a.place ? { location_text: a.place } : {}), ...(a.stall_no ? { stall_no: a.stall_no } : {}) };
    if (!Object.keys(p).length) return ask(d, L(c, 'What should I change?', 'Nibadilishe nini?'));
    const what = [a.open && L(c, `opens at ${a.open}`, `inafunguliwa ${a.open}`), a.close && L(c, `closes at ${a.close}`, `inafungwa ${a.close}`), a.till && `Till ${a.till}`, a.paybill && `Paybill ${a.paybill}`, a.pochi && `Pochi ${tidyPhone(a.pochi)}`, a.name && L(c, `is called ${a.name}`, `inaitwa ${a.name}`), a.phone && L(c, `phone ${tidyPhone(a.phone)}`, `simu ${tidyPhone(a.phone)}`), a.place && L(c, `is at ${a.place}`, `iko ${a.place}`), a.stall_no && L(c, `stall ${a.stall_no}`, `kibanda ${a.stall_no}`)].filter(Boolean) as string[];
    if ((a.till || a.paybill || a.pochi) && !c.confirmed) return confirm(d, L(c, `Customers will be told to pay to ${what.join(', ')}. Is that right?`, `Wateja wataambiwa walipe kwa ${what.join(', ')}. Ni sahihi?`));
    return say(E.saveBusiness(d, c.actor, p), L(c, `Changed: ${b.name} ${listOf(what, 'en')}.`, `Nimebadilisha: ${b.name} ${listOf(what, 'sw')}.`));
  } },
  set_setting: { about: 'Change a limit or a switch in Settings.', who: OWNER, schema: { key: z.enum(['cash_tolerance_kes', 'shrink_tolerance_pct', 'markdown_step_pct', 'plan_buffer_pct', 'target_margin_pct', 'supplier_limit_kes', 'voice', 'sound', 'food_prompts', 'auto_receipts']), value: z.union([z.number().nonnegative().max(1_000_000), z.boolean()]) }, run: (d, a, c) => {
    const k = a.key as keyof Settings;
    const m = NUMBERS[k as Num];
    if (m ? typeof a.value !== 'number' || (m[2] === 'pct' && a.value > 90) : typeof a.value !== 'boolean') return ask(d, L(c, 'What should it be?', 'Iwe ngapi?'));
    const n = E.saveBusiness(d, c.actor, { settings: { ...biz(d).settings, [k]: a.value } });
    if (m) return say(n, `${L(c, m[0], m[1])} ${m[2] === 'kes' ? kes(a.value) : `${num(a.value)}%`}.`);
    const sw: Record<string, [string, string]> = { voice: ['Spoken answers', 'Majibu kwa sauti'], sound: ['Sounds', 'Milio'], food_prompts: ['Food safety reminders', 'Vikumbusho vya usafi'], auto_receipts: ['Receipts by WhatsApp', 'Risiti kwa WhatsApp'] };
    return say(n, L(c, `${sw[k]![0]}: ${a.value ? 'on' : 'off'}.`, `${sw[k]![1]}: ${a.value ? 'imewashwa' : 'imezimwa'}.`), k === 'voice' ? { fx: { voice: a.value } } : {});
  } },
  set_zone_fee: { about: 'Set what delivery to a place costs.', who: OWNER, schema: { zone: name, fee_kes: z.number().int().nonnegative().max(100_000) }, run: (d, a, c) => {
    const have = findByName(Object.keys(biz(d).settings.zone_fees), a.zone, (x) => [x])[0] ?? cap(a.zone);
    return say(E.saveBusiness(d, c.actor, { settings: { ...biz(d).settings, zone_fees: { ...biz(d).settings.zone_fees, [have]: a.fee_kes } } }), L(c, `Delivery, ${have}: ${kes(a.fee_kes)}.`, `Kupeleka, ${have}: ${kes(a.fee_kes)}.`));
  } },
  add_fruit: { about: 'Start selling a fruit, with a first price if it was said.', who: OWNER, schema: { fruit: name, price_kes: amount.optional(), unit: UNIT.default('piece'), size: z.number().positive().max(1000).optional().describe('Pieces in the heap') }, run: (d, a, c) => {
    const known = CATALOGUE.find((x) => x.words.includes(a.fruit.toLowerCase()) || x.name_en.toLowerCase() === a.fruit.toLowerCase());
    const old = d.products.find((p) => wordsFor(p).includes(a.fruit.toLowerCase()) || p.name_en.toLowerCase() === (known?.name_en ?? a.fruit).toLowerCase());
    if (old?.active && !a.price_kes) return ask(d, L(c, `You already sell ${old.name_en.toLowerCase()}.`, `Tayari unauza ${old.name_sw.toLowerCase()}.`));
    const { words: _w, sells: _s, ...row } = known ?? { words: [], sells: [], name_en: cap(a.fruit), name_sw: cap(a.fruit) };
    const p = E.saveProduct(d, c.actor, old ? { id: old.id, active: true } : row);
    const f = p.data.products.find((x) => x.id === p.id)!;
    if (!a.price_kes) return { ...say(p.data, L(c, `${f.name_en} is on your list. What does one cost?`, `${f.name_sw} imeongezwa. Moja ni bei gani?`), { about: { product: f.name_en } }), next: { tool: 'add_price', args: { product: f.name_en, unit: a.unit }, field: 'price_kes' } };
    return addPrice(p.data, c, f.name_en, a.unit, a.price_kes, a.size);
  } },
  add_price: { about: 'Add another way to sell a fruit: by the piece, a heap of so many, or by the kilo.', who: OWNER, schema: { product: name, unit: UNIT.default('piece'), size: z.number().positive().max(1000).optional().describe('Pieces in the heap'), price_kes: amount }, run: (d, a, c) => addPrice(d, c, a.product, a.unit, a.price_kes, a.size) },
  stop_fruit: { about: 'Stop selling a fruit. Its past stays in the books.', who: OWNER, schema: { product: name }, run: (d, a, c) => {
    const p = product(d, c, a.product);
    if (!c.confirmed) return confirm(d, L(c, `Stop selling ${p.name_en.toLowerCase()}? It leaves the till; its past stays in the books.`, `Niondoe ${p.name_sw.toLowerCase()} kwenye mauzo? Historia yake inabaki.`));
    return say(E.saveProduct(d, c.actor, { id: p.id, active: false }).data, L(c, `${p.name_en} is off the till.`, `${p.name_sw} imeondolewa.`));
  } },
  add_licence: { about: 'Note when a licence, permit, stamp or certificate runs out, so I can remind you.', who: OWNER, schema: { kind: z.enum(['scale_stamp', 'food_certificate', 'business_permit', 'market_licence', 'stall_rent', 'hygiene_check', 'price_board']), due: day, staff: name.optional() }, run: (d, a, c) => {
    const s = a.staff ? worker(d, c, a.staff) : null;
    const old = d.compliance_items.find((x) => x.kind === a.kind && x.subject_id === (s?.id ?? null));
    const every = { scale_stamp: 365, food_certificate: 182, business_permit: 365, market_licence: 365, stall_rent: 30, hygiene_check: 7, price_board: 90 }[a.kind as 'scale_stamp'];
    const n = E.saveCompliance(d, c.actor, { id: old?.id, kind: a.kind, interval_days: old?.interval_days ?? every, next_due_on: a.due, subject_id: s?.id ?? null, note: old?.note ?? s?.name ?? null }).data;
    return say(n, L(c, `${COMPLIANCE_NAMES[a.kind as 'scale_stamp'][0]}: due ${dayWords(a.due, today(d, c))}. I will remind you before that.`, `${COMPLIANCE_NAMES[a.kind as 'scale_stamp'][1]}: ${dayWords(a.due, today(d, c), true)}. Nitakukumbusha kabla.`));
  } },
  set_look: { about: 'Change the language or the light or dark look of the app on this phone, or spoken answers.', who: ALL, schema: { lang: z.enum(['en', 'sw']).optional(), theme: z.enum(['light', 'dark']).optional(), voice: z.boolean().optional() }, run: (d, a, c) => {
    const l = a.lang ?? c.lang;
    return say(d, a.lang ? (l === 'sw' ? 'Sawa, sasa ni Kiswahili.' : 'All right, English it is.') : a.theme ? L(c, `The ${a.theme} look is on.`, a.theme === 'dark' ? 'Mwonekano wa giza umewashwa.' : 'Mwonekano wa mwanga umewashwa.') : a.voice === false ? L(c, 'I will answer quietly.', 'Nitajibu kwa maandishi tu.') : L(c, 'I will speak my answers.', 'Nitajibu kwa sauti.'), { fx: { lang: a.lang, theme: a.theme, voice: a.voice } });
  } },
  open_page: { about: 'Open a page of the app.', who: ALL, schema: { page: z.enum(['leo', 'uza', 'stoo', 'madeni', 'nunua', 'upotevu', 'funga', 'oda', 'wasambazaji', 'matumizi', 'mpesa', 'ripoti', 'leseni', 'wateja', 'wafanyakazi', 'mipangilio', 'printables', 'outbox', 'arifa', 'kalenda']), intent: z.string().max(20).optional() }, run: (d, a, c) => say(d, L(c, 'Here it is.', 'Hii hapa.'), { fx: { go: a.page, intent: a.intent } }) },
  lock_app: { about: 'Lock the app, so the next person needs their PIN.', who: ALL, schema: {}, run: (d, _a, c) => say(d, L(c, 'Locked. See you soon.', 'Imefungwa. Tuonane.'), { fx: { lock: true } }) },
};
function addPrice(d: FruitData, c: ToolCtx, q: string, unit: 'piece' | 'heap' | 'weight' | 'cup' | 'juice' | 'platter' | 'crate', price: number, size?: number): ToolResult {
  const p = product(d, c, q);
  const qty = unit === 'heap' ? size ?? askFor(L(c, `How many ${p.name_en.toLowerCase()} in a heap?`, `Fungu lina ${p.name_sw.toLowerCase()} ngapi?`), { tool: 'add_price', args: { product: p.name_en, unit, price_kes: price }, field: 'size' }) : unit === 'weight' ? 1000 : unit === 'crate' ? p.pieces_per_crate_hint ?? 1 : 1;
  const old = d.price_items.find((i) => i.product_id === p.id && i.kind === unit && i.qty === qty);
  const label = unit === 'heap' ? `${p.name_en} heap of ${qty}` : unit === 'weight' ? `${p.name_en} per kilo` : unit === 'crate' ? `${p.name_en} crate` : p.name_en;
  const r = E.savePriceItem(d, c.actor, old ? { id: old.id, price_kes: price, active: true } : { product_id: p.id, label, qty, price_kes: price, kind: unit });
  const t = r.data.price_items.find((i) => i.id === r.id)!;
  return say(r.data, L(c, `${tn(r.data, c, t)} is on the till at ${kes(price)}.`, `${tn(r.data, c, t)} iko kwenye mauzo kwa ${kes(price)}.`), { about: { product: p.name_en } });
}

// ── The calendar ───────────────────────────────────────────────────────────────────────────────────────────────────
type Ev = FruitData['calendar_events'][number];
function event(d: FruitData, c: ToolCtx, a: { id?: string; event?: string }): Ev {
  const list = E.eventsFor(d, c.actor);
  const byId = list.find((e) => e.id === a.id);
  if (byId) return byId;
  const live = list.filter((e) => e.repeat !== 'none' || e.starts_on >= addDays(today(d, c), -7));
  const hit = findByName(live, a.event ?? '', (e) => [e.title, e.notes]);
  if (hit.length === 1) return hit[0]!;
  if (hit.length > 1) { const next = nextUp(hit, today(d, c), '00:00'); if (next && new Set(hit.map((e) => e.title)).size === 1) return next.event; throw new Ask(L(c, `Which one: ${hit.slice(0, 4).map((e) => `${e.title}, ${whenWords(e, today(d, c), 'en')}`).join(' or ')}?`, `Ipi: ${hit.slice(0, 4).map((e) => `${e.title}, ${whenWords(e, today(d, c), 'sw')}`).join(' au ')}?`)); }
  throw new Ask(L(c, live.length ? `I do not find that in your calendar. You have ${listOf(live.slice(0, 4).map((e) => e.title), 'en')}.` : 'Your calendar is empty.', live.length ? `Sipati hilo kwenye kalenda yako. Una ${listOf(live.slice(0, 4).map((e) => e.title), 'sw')}.` : 'Kalenda yako haina kitu.'));
}
const EVENT_ROW = (d: FruitData, c: ToolCtx) => (o: ReturnType<typeof occurrences>[number]) => ({ label: o.event.title, sub: `${dayWords(o.on, today(d, c), c.lang === 'sw')}${o.at ? ` ${o.at}` : ''}`, value: o.done ? L(c, 'Done', 'Tayari') : undefined, tone: o.done ? 'leaf' as const : undefined });
const REPEAT = z.enum(['none', 'daily', 'every', 'weekly', 'monthly', 'yearly']);
const DIARY: Record<string, Tool> = {
  book_event: { about: 'Book something in the calendar with an alarm that rings on the phone; it can repeat.', who: ALL, schema: { title: name, date: day, time: TIME.optional(), repeat: REPEAT.default('none'), repeat_every: z.number().int().min(1).max(365).default(1), remind_before: z.number().int().nonnegative().max(10_080).default(0).describe('Minutes before that it rings'), remind_days: z.array(z.number().int().min(1).max(60)).max(6).optional().describe('Also a reminder this many days before'), sound: z.enum(['soko_bell', 'mango_marimba', 'basket_drum']).optional(), notes: z.string().max(400).optional(), who: name.optional().describe('Whom it rings for: a person who works here, or "everyone"; without it, the person speaking') }, run: (d, a, c) => {
    const all = a.who && /^(all|every(one|body)|us|the staff|staff|wote|sote|wafanyakazi)$/i.test(a.who);
    const s = a.who && !all ? worker(d, c, a.who) : null;
    if ((all || (s && s.id !== c.actor.id)) && c.actor.role !== 'owner') return ask(d, L(c, 'Only the owner books for other people.', 'Ni mmiliki tu anayewapangia wengine.'));
    const r = E.saveEvent(d, c.actor, { title: a.title, starts_on: a.date, start_time: a.time ?? null, repeat: a.repeat, repeat_every: a.repeat_every, alarm_before: a.remind_before, remind_days: a.remind_days ?? [], alarm_sound: a.sound ?? null, notes: a.notes ?? '', kind: eventKind(a.title), staff_id: all ? null : s?.id ?? c.actor.id });
    const e = r.data.calendar_events.find((x) => x.id === r.id)!;
    const early = a.remind_before >= 1440 ? L(c, `${plural(a.remind_before / 1440, 'day')} before`, `siku ${num(a.remind_before / 1440)} kabla`) : a.remind_before >= 60 && a.remind_before % 60 === 0 ? L(c, `${plural(a.remind_before / 60, 'hour')} before`, `saa ${num(a.remind_before / 60)} kabla`) : a.remind_before ? L(c, `${num(a.remind_before)} minutes before`, `dakika ${num(a.remind_before)} kabla`) : '';
    return say(r.data, `${L(c, 'Booked', 'Nimepanga')}: ${e.title}, ${whenWords(e, today(d, c), c.lang)}. ${early ? L(c, `The alarm rings ${early}.`, `Kengele italia ${early}.`) : L(c, s && s.id !== c.actor.id ? `It rings on ${s.name}'s phone.` : all ? "It rings on everyone's phone." : e.start_time ? 'Your phone will ring.' : 'Your phone rings at 06:00 that day.', s && s.id !== c.actor.id ? `Italia kwenye simu ya ${s.name}.` : all ? 'Italia kwenye simu za wote.' : e.start_time ? 'Simu yako italia.' : 'Simu yako italia saa 06:00 siku hiyo.')}`, { about: { event: e.title }, json: { id: r.id, starts_on: e.starts_on, time: e.start_time, repeat: e.repeat }, chips: [{ label: L(c, 'Open the calendar', 'Fungua kalenda'), fx: { go: 'kalenda', intent: e.starts_on } }] });
  } },
  list_events: { about: 'What is booked: a day, or the coming days.', who: ALL, schema: { date: day.optional(), days: z.number().int().min(1).max(60).default(7) }, run: (d, a, c) => {
    const from = a.date ?? today(d, c);
    const all = occurrences(E.eventsFor(d, c.actor), from, a.date ? a.date : addDays(from, a.days - 1)).filter((o) => a.date || !o.done);
    // Over several days, what comes every day is said once.
    const list = a.date ? all : all.filter((o, i) => all.findIndex((x) => x.event.id === o.event.id) === i);
    const one = a.date ? dayWords(a.date, today(d, c), c.lang === 'sw') : '';
    return say(d, list.length ? `${a.date ? cap(one) : L(c, 'Coming up', 'Yanayokuja')}: ${listOf(list.slice(0, 4).map((o) => `${o.event.title}${a.date ? '' : ` ${dayWords(o.on, today(d, c), c.lang === 'sw')}`}${o.at ? L(c, ` at ${o.at}`, ` ${o.at}`) : ''}${o.done ? L(c, ' (done)', ' (tayari)') : ''}`), c.lang)}.` : L(c, a.date ? `Nothing is booked ${one}.` : `Nothing is booked for the next ${num(a.days)} days.`, a.date ? `Hakuna kilichopangwa ${one}.` : `Hakuna kilichopangwa siku ${num(a.days)} zijazo.`), { card: list.length ? { type: 'list', title: L(c, 'Calendar', 'Kalenda'), rows: list.slice(0, 10).map(EVENT_ROW(d, c)), go: 'kalenda' } : undefined, about: list.length === 1 ? { event: list[0]!.event.title } : undefined, json: list.map((o) => ({ id: o.event.id, title: o.event.title, on: o.on, time: o.at, done: o.done })) });
  } },
  move_event: { about: 'Move something booked to another day or time, or change its repeat, name or alarm.', who: ALL, schema: { event: name.optional(), id: z.string().optional(), date: day.optional(), time: TIME.optional(), repeat: REPEAT.optional(), repeat_every: z.number().int().min(1).max(365).optional(), title: name.optional(), remind_before: z.number().int().nonnegative().max(10_080).optional(), alarm: z.boolean().optional() }, run: (d, a, c) => {
    const e = event(d, c, a);
    if (!a.date && !a.time && !a.repeat && !a.title && a.remind_before === undefined && a.alarm === undefined) return ask(d, L(c, `When should I move ${e.title} to?`, `Nisogeze ${e.title} hadi lini?`));
    const n = E.saveEvent(d, c.actor, { id: e.id, title: a.title, starts_on: a.date, start_time: a.time, repeat: a.repeat, repeat_every: a.repeat_every, alarm_before: a.remind_before, alarm: a.alarm }).data;
    const x = n.calendar_events.find((y) => y.id === e.id)!;
    return say(n, a.alarm === false ? L(c, `${x.title} stays booked, without an alarm.`, `${x.title} inabaki, bila kengele.`) : L(c, `Moved: ${x.title}, ${whenWords(x, today(d, c), 'en')}.`, `Nimesogeza: ${x.title}, ${whenWords(x, today(d, c), 'sw')}.`), { about: { event: x.title } });
  } },
  cancel_event: { about: 'Take something off the calendar.', who: ALL, schema: { event: name.optional(), id: z.string().optional() }, run: (d, a, c) => {
    const e = event(d, c, a);
    if (e.repeat !== 'none' && !c.confirmed) return confirm(d, L(c, `${e.title} comes ${repeatWords(e, 'en')}. Take all of it off the calendar?`, `${e.title} hurudi ${repeatWords(e, 'sw')}. Niondoe yote kwenye kalenda?`));
    return say(E.dropEvent(d, c.actor, e.id), L(c, `${e.title} is off the calendar.`, `${e.title} imeondolewa kwenye kalenda.`));
  } },
  finish_event: { about: 'Mark something booked as done for a day.', who: ALL, schema: { event: name.optional(), id: z.string().optional(), date: day.optional() }, run: (d, a, c) => {
    const e = event(d, c, a);
    const near = occurrences([e], addDays(today(d, c), -7), addDays(today(d, c), 30)).filter((o) => !o.done);
    const on = a.date ?? (near.filter((o) => o.on <= today(d, c)).pop() ?? near[0])?.on;
    if (!on) return say(d, L(c, `${e.title} is already done.`, `${e.title} tayari imekamilika.`));
    const n = E.finishEvent(d, c.actor, e.id, on);
    const next = e.repeat === 'none' ? null : nextUp(n.calendar_events.filter((x) => x.id === e.id), addDays(on, 1), '00:00');
    return say(n, L(c, `Done: ${e.title}.${next ? ` The next one is ${dayWords(next.on, today(d, c))}.` : ''}`, `Tayari: ${e.title}.${next ? ` Inayofuata ni ${dayWords(next.on, today(d, c), true)}.` : ''}`), { sticker: 'well_done', about: { event: e.title } });
  } },
  set_alarm_sound: { about: 'Choose the alarm sound, or hear it.', who: ALL, schema: { sound: z.string().max(40).optional() }, run: (d, a, c) => {
    const s: SoundId | undefined = isSound(a.sound) ? a.sound : findByName(SOUNDS, a.sound ?? '', (x) => [x.en, x.sw])[0]?.id;
    const now = biz(d).settings.alarm_sound ?? 'soko_bell';
    const nm = (id: SoundId) => { const x = SOUNDS.find((y) => y.id === id)!; return L(c, x.en, x.sw); };
    const chips: Chip[] = SOUNDS.filter((x) => x.id !== (s ?? now)).map((x) => ({ label: nm(x.id), call: { tool: 'set_alarm_sound', args: { sound: x.id } } }));
    if (!s) return { ...ask(d, L(c, `The alarm is ${nm(now)}. There are three: ${listOf(SOUNDS.map((x) => x.en), 'en')}. Which one?`, `Kengele ni ${nm(now)}. Kuna tatu: ${listOf(SOUNDS.map((x) => x.sw), 'sw')}. Ipi?`)), chips };
    if (c.actor.role !== 'owner') return say(d, L(c, `This is ${nm(s)}.`, `Hii ni ${nm(s)}.`), { fx: { sound: s }, chips });
    return say(E.saveBusiness(d, c.actor, { settings: { ...biz(d).settings, alarm_sound: s } }), L(c, `The alarm is now ${nm(s)}. Listen.`, `Kengele sasa ni ${nm(s)}. Sikiliza.`), { fx: { sound: s }, chips });
  } },
};

// ── What it keeps in mind, and the day ─────────────────────────────────────────────────────────────────────────────
/** Whom or what a note is about, by the names in it. */
function aboutWhom(d: FruitData, text: string): { about: 'customer' | 'supplier' | 'product' | 'staff' | null; about_id: ID | null } {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `;
  const has = (n: string) => n.length > 2 && t.includes(` ${n.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `);
  const c = d.customers.find((x) => has(x.name) || has(x.nickname)) ?? d.customers.find((x) => x.name.split(' ').some((w) => w.length > 4 && !/^(mama|baba|demo|office|school)$/i.test(w) && has(w)));
  if (c) return { about: 'customer', about_id: c.id };
  const s = d.suppliers.find((x) => has(x.name) || has(x.name.split(' ')[0]!)); if (s) return { about: 'supplier', about_id: s.id };
  const w = d.staff.find((x) => has(x.name) || has(firstName(x.name))); if (w) return { about: 'staff', about_id: w.id };
  const p = d.products.find((x) => wordsFor(x).some((y) => has(y))); if (p) return { about: 'product', about_id: p.id };
  return { about: null, about_id: null };
}
const MIND: Record<string, Tool> = {
  remember: { about: 'Keep something in mind for later, in the person\'s own words.', who: ALL, schema: { text: z.string().trim().min(3).max(400) }, run: (d, a, c) => {
    const w = aboutWhom(d, a.text);
    return say(E.keepInMind(d, c.actor, { text: cap(a.text), ...w }).data, L(c, 'I will remember that.', 'Nitakumbuka hilo.'), { about: w.about === 'customer' ? { customer: d.customers.find((x) => x.id === w.about_id)?.name } : undefined });
  } },
  recall: { about: 'Say what was asked to be remembered, about someone or something, or all of it.', who: ALL, schema: { query: z.string().max(120).optional() }, run: (d, a, c) => {
    const all = E.memoriesFor(d, c.actor);
    const w = a.query ? aboutWhom(d, a.query) : null;
    const words = (a.query ?? '').toLowerCase().split(/\W+/).filter((x: string) => x.length > 3);
    const list = !a.query ? all : all.filter((m) => (w?.about_id && m.about_id === w.about_id) || words.some((x: string) => m.text.toLowerCase().includes(x)));
    const cu = w?.about === 'customer' ? d.customers.find((x) => x.id === w.about_id) : undefined;
    if (cu && !list.length) return PEOPLE.customer_story!.run(d, { customer: cu.name }, c);
    return say(d, list.length ? list.slice(-6).map((m) => m.text.replace(/[.\s]+$/, '')).join('. ') + '.' : L(c, a.query ? 'You have not told me anything about that yet.' : 'You have not asked me to remember anything yet. Say "Remember that..."', a.query ? 'Bado hujaniambia lolote kuhusu hilo.' : 'Bado hujaniambia nikumbuke chochote. Sema "Kumbuka kwamba..."'), { card: list.length > 1 ? { type: 'list', title: L(c, 'What I remember', 'Ninachokumbuka'), rows: list.slice(-10).reverse().map((m) => ({ label: m.text, sub: dayWords(businessDay(m.created_at, start(d)), today(d, c), c.lang === 'sw') })) } : undefined, about: cu ? { customer: cu.name } : undefined, json: list.map((m) => m.text) });
  } },
  forget: { about: 'Forget something that was asked to be remembered.', who: ALL, schema: { query: z.string().trim().min(2).max(200) }, run: (d, a, c) => {
    const words = a.query.toLowerCase().split(/\W+/).filter((x: string) => x.length > 2);
    const all = E.memoriesFor(d, c.actor);
    const scored = all.map((m) => ({ m, s: words.filter((x: string) => m.text.toLowerCase().includes(x)).length })).filter((x) => x.s).sort((x, y) => y.s - x.s || y.m.created_at.localeCompare(x.m.created_at));
    const hit = /^(that|it|hilo|hiyo)$/i.test(a.query) ? all[all.length - 1] : scored[0]?.m;
    return hit ? say(E.forgetMemory(d, c.actor, hit.id), L(c, `Forgotten: ${hit.text}`, `Nimesahau: ${hit.text}`)) : ask(d, L(c, 'I have nothing like that in mind.', 'Sina kitu kama hicho akilini.'));
  } },
  what_was_done: { about: 'What I did for this person on a day, from the book of actions.', who: ALL, schema: { date: day.optional() }, run: (d, a, c) => {
    const on = a.date ?? today(d, c);
    const list = d.agent_actions.filter((x) => x.on_behalf_of === c.actor.id && businessDay(x.created_at, start(d)) === on).map((x) => ({ at: hhmm(x.created_at), text: (x.result as { text?: string } | null)?.text ?? '' })).filter((x) => x.text);
    return say(d, list.length ? L(c, `I did ${plural(list.length, 'thing')} for you ${dayWords(on, today(d, c))}. The last: ${list[list.length - 1]!.text}`, `Nimekufanyia mambo ${num(list.length)} ${dayWords(on, today(d, c), true)}. La mwisho: ${list[list.length - 1]!.text}`) : L(c, `You have not given me anything to do ${dayWords(on, today(d, c))} yet.`, `Bado hujanipa kazi ${dayWords(on, today(d, c), true)}.`), { card: list.length > 1 ? { type: 'list', title: L(c, 'What I did', 'Nilichofanya'), rows: list.slice(-10).reverse().map((x) => ({ label: x.text, sub: x.at })) } : undefined });
  } },
  day_story: { about: 'How the business stands now, in a few sentences.', who: STALL, schema: {}, run: (d, _a, c) => {
    if (c.actor.role !== 'owner') return say(d, dayLine(d, c.now, c.lang, c.actor) || L(c, 'All is well.', 'Kila kitu kiko sawa.'));
    const h = hourOf(c.now);
    const list = brief(d, h >= 4 && h < 11 ? 'dawn' : h < 18 ? 'midday' : 'evening', c.now, c.lang);
    const next = nudges(d, c.now, c.lang, c.actor)[0];
    return say(d, [...list, next ? `${next.title}. ${next.body}` : ''].filter(Boolean).join('\n'), { chips: next?.chips, about: next?.focus, next: next?.next });
  } },
  what_next: { about: 'What needs doing now, the most pressing first, with a button for each.', who: ALL, schema: {}, run: (d, _a, c) => {
    const list = nudges(d, c.now, c.lang, c.actor);
    const one = list[0];
    if (!one) { const soon = nextUp(E.ringsFor(d, c.actor.id), today(d, c), hhmm(c.now), 7); return say(d, soon ? L(c, `Nothing needs you now. Next is ${soon.event.title}, ${dayWords(soon.on, today(d, c))}${soon.at ? ` at ${soon.at}` : ''}.`, `Hakuna kinachokuhitaji sasa. Kinachofuata ni ${soon.event.title}, ${dayWords(soon.on, today(d, c), true)}${soon.at ? ` ${soon.at}` : ''}.`) : L(c, 'Nothing needs you now. Rest a little.', 'Hakuna kinachokuhitaji sasa. Pumzika kidogo.'), { sticker: 'well_done' }); }
    return say(d, `${one.title}. ${one.body}${list.length > 1 ? L(c, ` Then ${plural(list.length - 1, 'more thing')}.`, ` Kisha mambo ${num(list.length - 1)} zaidi.`) : ''}`, { chips: one.chips, about: one.focus, next: one.next, card: list.length > 1 ? { type: 'list', title: L(c, 'To do', 'Ya kufanya'), rows: list.slice(0, 6).map((n) => ({ label: n.title, sub: n.body.split('. ')[0] })) } : undefined });
  } },
};

const JOKES: Array<[string, string]> = [
  ['Why did the banana go to the clinic? It was not peeling well.', 'Kwa nini ndizi ilienda kliniki? Ilihisi ganda lake linabanduka.'],
  ['What do you call a sad mango? A blue mango. Sell it before it cries.', 'Embe yenye huzuni inaitwaje? Embe bluu. Iuze kabla haijalia.'],
  ['Why did the orange stop halfway up the hill? It ran out of juice.', 'Kwa nini chungwa lilisimama katikati ya mlima? Juisi iliisha.'],
  ['What did the pawpaw say to the pineapple? "Take off that crown, you are not the queen of this stall. Beth is."'.replace('Beth', 'The owner'), 'Papai liliambia nanasi nini? "Vua taji hilo, wewe si malkia wa kibanda hiki. Mwenye kibanda ndiye."'],
  ['Why are grapes never lonely? They come in bunches.', 'Kwa nini zabibu haziwi na upweke? Huja kwa vishada.'],
];
MIND.joke = { about: 'A short fruit joke, when someone wants to laugh.', who: ALL, schema: {}, run: (d, _a, c) => say(d, L(c, ...JOKES[Math.floor(c.now.getTime() / 1000) % JOKES.length]!)) };

export const MORE: Record<string, Tool> = { ...M_PESA, ...MONEY, ...PEOPLE, ...TEAM, ...SETTINGS, ...DIARY, ...MIND };
/** Used by the assistant to know which calls only read. */
export const READ_ONLY = new Set(['get_today', 'get_summary', 'get_price', 'get_stock', 'get_sell_today', 'buying_plan', 'list_orders', 'find_customer', 'list_debtors', 'supplier_balance', 'get_report', 'get_margins', 'get_spoilage', 'get_cash_check', 'reconcile_list', 'compliance_status', 'get_alerts', 'search', 'send_sticker',
  'list_payments', 'list_purchases', 'list_expenses', 'customer_story', 'top_customers', 'list_messages', 'list_staff', 'staff_sales', 'set_look', 'open_page', 'lock_app', 'list_events', 'recall', 'what_was_done', 'day_story', 'what_next', 'message_supplier', 'joke']);
export type { ToolCall };
