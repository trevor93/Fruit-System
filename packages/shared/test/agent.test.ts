// The Fruit Agent does everything the screens do. Sentences in both languages, whole conversations, and two guards: no
// write of the engine and no tool may be out of reach of speech.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { interpret } from '../src/brain';
import { makeDemo } from '../src/demo';
import { eventsFor, undoLast } from '../src/engine';
import { balances } from '../src/ledger';
import { customerFacts, newFaces } from '../src/loyalty';
import { addDays, kes } from '../src/money';
import { guessItems, waitingPayments } from '../src/payments';
import { canUser } from '../src/permissions';
import { nudges } from '../src/proactive';
import { liveSales } from '../src/sales';
import { productOnHand } from '../src/stock';
import { knownOf, runCall, talkTurn, type Said, type Talk, type TalkCtx } from '../src/talk';
import { TOOLS } from '../src/tools';
import { biz, type FruitData, type Role } from '../src/types';

const now = new Date('2026-11-24T10:00:00.000Z'); // Tuesday 13:00
const today = '2026-11-24';
let demo: FruitData;
beforeAll(() => { demo = makeDemo(now); }, 60_000);
const as = (role: Role = 'owner', lang: 'en' | 'sw' = 'en'): TalkCtx => { const s = demo.staff.find((x) => x.role === role)!; return { actor: { id: s.id, role, kind: 'staff', permissions: s.permissions }, lang, now }; };
/** A whole conversation; the last answer, the book after it, and everything said. */
function chat(lines: string[], c = as(), d = demo): { d: FruitData; last: Said; all: Said[]; talk: Talk } {
  let talk: Talk = { focus: {} };
  const all: Said[] = [];
  lines.forEach((q, i) => { const t = talkTurn(d, q, talk, { ...c, now: new Date(now.getTime() + (i + 1) * 4000) }); d = t.data; talk = t.talk; all.push(...t.said); });
  return { d, last: all[all.length - 1]!, all, talk };
}
const staff = (d: FruitData, n: string) => d.staff.find((s) => s.name.startsWith(n))!;
const cust = (d: FruitData, n: string) => d.customers.find((s) => s.name === n)!;

const SENTENCES: Array<[string, string, Record<string, unknown>?]> = [
  // The counter
  ['Sold three heaps of mango cash', 'record_sale'], ['Nimeuza fungu tatu za embe', 'record_sale'], ['undo', 'undo_last_action'], ['Six mangoes spoiled', 'record_spoilage'], ['Made 5 fruit salad cups', 'make_cups'], ['I counted 40 mangoes', 'record_stock_count'], ['The crate has 75 mangoes', 'count_received'],
  ['How much did we sell today?', 'get_today'], ['How much did we make this week?', 'get_summary'], ['What is the price of avocado?', 'get_price'], ['How many mangoes are left?', 'get_stock'], ['What must sell today?', 'get_sell_today'], ['Which fruit makes the most money?', 'get_margins'],
  ['Mark down the mangoes to 20', 'mark_down', { price_kes: 20 }], ['Lower the avocados to 25 each', 'mark_down', { price_kes: 25 }], ['Mark everything down', 'mark_down_all'], ['Punguza bei zote', 'mark_down_all'], ['How much spoiled this week?', 'get_spoilage'], ['How is the cash check?', 'get_cash_check'],
  // Buying, suppliers, expenses
  ['Bought 2 crates of mangoes from Wakulima for 3000', 'record_purchase'], ['The mangoes cost 3000', 'price_purchase', { cost_kes: 3000 }], ['What should I buy tomorrow?', 'buying_plan'], ['What did we buy today?', 'list_purchases'], ['Tulinunua nini jana', 'list_purchases', { period: 'yesterday' }],
  ['Add a supplier called Kamau Farm 0733 222 111', 'add_supplier', { name: 'Kamau Farm', phone: '0733 222 111' }], ['ongeza msambazaji Shamba la Juma', 'add_supplier'], ['What do I owe Wakulima?', 'supplier_balance'], ['Paid Wakulima 2000', 'pay_supplier'], ['Send the buying list to Wakulima', 'message_supplier'],
  ['Record 500 for transport', 'record_expense', { category: 'transport', amount_kes: 500 }], ['boda 200', 'record_expense'], ['What did I spend this week?', 'list_expenses', { period: 'week' }], ['matumizi ya leo', 'list_expenses', { period: 'today' }], ['Delete the expense of 50', 'remove_expense', { amount_kes: 50 }],
  // Closing
  ['Close the day with 3000', 'close_day', { counted_cash: 3000 }], ['There is 2,350 in the box', 'close_day', { counted_cash: 2350 }], ['Funga siku na elfu tatu', 'close_day', { counted_cash: 3000 }],
  // Orders
  ['Order 5 heaps of mango for Mama Achieng tomorrow', 'create_order'], ['My orders today', 'list_orders'], ['Order 1037 is packed', 'update_order', { code: 'TM-1037', status: 'packed' }], ['Give order 1037 to Musa', 'assign_order', { code: 'TM-1037' }], ['Musa apeleke oda 1037', 'assign_order'],
  // Customers and debts
  ['Add customer Peter 0712 345 678', 'add_customer'], ['Add Mama Rose as a customer 0711 222 333', 'add_customer', { name: 'Mama Rose' }], ['How much does Mama Achieng owe?', 'find_customer'], ['Mama Achieng took 2 heaps of mango on credit', 'add_debt'], ['Mama Achieng paid 200', 'record_payment'], ['Who owes me?', 'list_debtors'], ['Remind Mama Achieng', 'draft_reminders'],
  ['Tell me about Mama Achieng', 'customer_story'], ['Who are my best customers?', 'top_customers'], ['Wateja wangu bora ni nani?', 'top_customers'], ['Make Mama Achieng a favourite', 'edit_customer', { favourite: true }], ["Set Baba Kevin's limit to 2000", 'edit_customer', { credit_limit_kes: 2000 }], ["Mama Achieng's phone is 0722 111 222", 'edit_customer', { phone: '0722 111 222' }], ["Mama Achieng's birthday is 12 March", 'edit_customer', { birthday: '03-12' }],
  ['Give Mama Achieng a free banana', 'give_reward', { gift: 'a free banana' }], ['mpe Mama Achieng zawadi', 'give_reward'], ['Shiku took her usual', 'sell_usual'], ['Every 8 visits get a free banana', 'set_rewards', { every: 8, gift: 'a free banana' }], ['kila ziara 8 wapate ndizi ya bure', 'set_rewards', { every: 8 }],
  ['Tell Mama Achieng that fresh mangoes are here', 'message_customer', { customer: 'Mama Achieng', message: 'fresh mangoes are here' }], ['mwambie Mama Achieng kwamba embe mpya zimefika', 'message_customer'], ['Tell my favourite customers that mangoes are cheap today', 'message_customer', { customer: 'favourites' }], ['Send the messages', 'list_messages'], ['Delete the messages', 'drop_messages'],
  // M-Pesa
  ['Who paid today?', 'list_payments', { period: 'today' }], ['nani amelipa leo', 'list_payments'], ['Show me the M-Pesa payments', 'list_payments'], ['The 200 from Peris was for mangoes', 'describe_payment', { amount_kes: 200 }], ['Which payments are waiting?', 'describe_payment'], ['Set the payment aside, it is not ours', 'set_aside_payment'],
  // The staff
  ["Don't let Asha sell on credit", 'set_permission', { actions: ['debt_record'], allow: false }], ['Do not let Asha sell on credit', 'set_permission', { actions: ['debt_record'], allow: false }], ['Can Asha sell on credit?', 'list_staff'], ['Asha asiuze kwa deni', 'set_permission', { actions: ['debt_record'], allow: false }], ['Let Brian see the money', 'set_permission', { actions: ['see_money'], allow: true }], ['Asha can no longer count the stock', 'set_permission', { actions: ['count'], allow: false }], ['What can Asha do?', 'list_staff'], ['Who works here?', 'list_staff'],
  ['Add Juma as a seller with pin 4321', 'add_staff', { name: 'Juma', role: 'seller', pin: '4321' }], ['Hire a new rider called Peter Otieno', 'add_staff', { name: 'Peter Otieno', role: 'delivery' }], ['Switch off Brian', 'set_staff', { active: false }], ['Make Musa a seller', 'set_staff', { role: 'seller' }], ["Change Asha's pin to 9090", 'set_pin', { pin: '9090' }], ['Who sold the most this week?', 'staff_sales'], ['How much did Asha sell today?', 'staff_sales'],
  // Settings, licences, pages
  ['We open at 6', 'set_business', { open: '06:00' }], ['We close at 8', 'set_business', { close: '20:00' }], ['Our till number is 5551234', 'set_business', { till: '5551234' }], ['My target margin is 35 percent', 'set_setting', { key: 'target_margin_pct', value: 35 }], ['Turn on receipts', 'set_setting', { value: true }], ['Delivery to Kilimani is 150', 'set_zone_fee'], ['Start selling pears at 40 each', 'add_fruit', { fruit: 'Pear', price_kes: 40 }],
  ['Sell mangoes in heaps of 5 for 120', 'add_price', { unit: 'heap', size: 5, price_kes: 120 }], ['Stop selling guavas', 'stop_fruit'], ['Mangoes are now 35 each', 'set_price', { price_kes: 35 }], ['Set the price of mango to 35', 'set_price'], ['Make it dark', 'set_look', { theme: 'dark' }], ['Speak Kiswahili', 'set_look', { lang: 'sw' }], ['Open the reports page', 'open_page', { page: 'ripoti' }], ['fungua ukurasa wa ripoti', 'open_page', { page: 'ripoti' }], ['lock the app', 'lock_app'],
  ['The business permit runs out on 15 December', 'add_licence', { kind: 'business_permit', due: '2026-12-15' }], ['The scale is stamped', 'mark_compliance_done', { kind: 'scale_stamp' }], ['When does the permit expire?', 'compliance_status'], ['Any alerts?', 'get_alerts'],
  // The calendar
  ['Remind me to buy ice every Monday at 5am', 'book_event', { title: 'Buy ice', time: '05:00', repeat: 'weekly' }], ['nikumbushe kesho saa kumi na moja asubuhi ninunue barafu', 'book_event', { title: 'Kununua barafu', date: '2026-11-25', time: '05:00' }], ['Remind Asha to open the stall tomorrow at 6', 'book_event', { who: 'Asha Demo' }], ['wake me up at 4', 'book_event', { time: '04:00' }], ['What is on my calendar?', 'list_events'], ['kalenda yangu', 'list_events'],
  ['Move the ice to Friday', 'move_event', { date: '2026-11-27' }], ['Cancel the ice alarm', 'cancel_event'], ['Done with the knives', 'finish_event'], ['Change the alarm sound to basket drum', 'set_alarm_sound', { sound: 'basket drum' }],
  // Its own mind
  ['Remember that Mama Achieng likes ripe mangoes', 'remember'], ['Kumbuka kwamba Baba Kevin hulipa Ijumaa', 'remember'], ['What do you remember about Mama Achieng?', 'recall'], ['Forget that', 'forget'], ['What did you do for me today?', 'what_was_done'], ['How is business?', 'day_story'], ['biashara ikoje', 'day_story'], ['What should I do now?', 'what_next'], ['nifanye nini sasa', 'what_next'], ['How much profit this month?', 'get_report'], ['Tell me a joke', 'joke'],
];
/** Reached by a button, by the talk itself, or only by the live Hermes assistant. */
const NOT_SPOKEN = new Set(['reconcile_list', 'match_payment', 'reopen_payment', 'read_mpesa', 'correct_last', 'record_busy_tally', 'void_sale', 'search', 'send_sticker']);

describe('every page can be done by speaking', () => {
  it.each(SENTENCES)('"%s" → %s', (text, tool, args) => {
    const p = interpret(text, knownOf(demo, as()));
    expect(p.call.tool).toBe(tool);
    if (args) expect(p.call.args).toMatchObject(args);
  });
  it('no tool is out of reach', () => {
    const said = new Set(SENTENCES.map((x) => x[1]));
    expect(Object.keys(TOOLS).filter((t) => !said.has(t) && !NOT_SPOKEN.has(t))).toEqual([]);
  });
  it('no write of the engine is out of reach', () => {
    const src = (f: string) => readFileSync(new URL(`../src/${f}.ts`, import.meta.url), 'utf8');
    const tools = src('tools') + src('tools-more') + src('toolkit');
    const writes = ['recordSale', 'voidSale', 'recordPurchase', 'pricePurchase', 'countReceived', 'paySupplier', 'recordSpoilage', 'markDown', 'makeCups', 'recordCount', 'closeDay', 'addDebt', 'recordPayment', 'recordExpense', 'deleteExpense', 'createOrder', 'setOrderStatus', 'payOrder', 'assignRider', 'receiveMpesa', 'applyMatch', 'ignoreTxn', 'describePayment', 'reopenPayment', 'draftMessage', 'setMessage', 'saveProduct', 'savePriceItem', 'saveSupplier', 'saveCustomer', 'saveStaff', 'saveBusiness', 'markCompliance', 'saveCompliance', 'saveEvent', 'dropEvent', 'finishEvent', 'keepInMind', 'forgetMemory', 'giveReward', 'undoLast'];
    expect(writes.filter((w) => !tools.includes(`E.${w}(`))).toEqual([]);
  });
});

describe('the brain: what was just said', () => {
  it('puts the last thing right: the number, the fruit, how it was paid, who it was for', () => {
    const n = liveSales(demo.sales).length;
    const a = chat(['Sold two heaps of mango cash', 'no, three']);
    expect(a.last.text).toContain('3 × Mango heap of 4, KSh 300');
    expect(liveSales(a.d.sales)).toHaveLength(n + 1);
    expect(productOnHand(a.d, a.d.products.find((p) => p.key === 'mango')!.id)).toBe(productOnHand(demo, demo.products.find((p) => p.key === 'mango')!.id) - 12);
    expect(chat(['Sold two heaps of mango cash', 'it was M-Pesa']).d.sales.filter((s) => !s.void_of && s.status === 'complete').pop()!.method).toBe('mpesa');
    const b = chat(['Sold 3 mangoes cash', 'it was for Mama Achieng']);
    expect(liveSales(b.d.sales).pop()!.customer_id).toBe(cust(b.d, 'Mama Achieng').id);
    expect(chat(['Six mangoes spoiled', 'sorry, bananas']).last.text).toContain('6 bananas');
  });
  it('a correction that cannot be written leaves the first one as it was', () => {
    const a = chat(['Six mangoes spoiled', 'no, nine thousand']);
    expect(a.last.wrote).toBeFalsy();
    expect(a.d.stock_moves).toEqual(chat(['Six mangoes spoiled']).d.stock_moves.map((m, i) => ({ ...m, id: a.d.stock_moves[i]!.id })));
  });
  it('"and five bananas", "same for Baba Kevin", "another one"', () => {
    const a = chat(['Sold two heaps of mango cash', 'and 5 bananas', 'same for Baba Kevin', 'one more']);
    expect(a.all.map((s) => s.tool)).toEqual(['record_sale', 'record_sale', 'record_sale', 'record_sale']);
    expect(a.all[1]!.text).toContain('5 × Banana');
    expect(liveSales(a.d.sales).slice(-2)[0]!.customer_id).toBe(cust(a.d, 'Baba Kevin').id);
    expect(a.last.text).toContain('1 × Banana');
  });
  it('"her", "his phone", "remind her" mean the customer just named', () => {
    const owed = balances(demo.credit_ledger).get(cust(demo, 'Mama Achieng').id)!;
    const a = chat(['Mama Achieng took 2 heaps of mango on credit', 'how much does she owe?', 'she paid 100', 'remind her', 'her phone is 0722 111 222']);
    expect(a.all[1]!.text).toContain(kes(owed + 200));
    expect(a.all[2]!.text).toContain(kes(owed + 100));
    expect(a.d.outbox.filter((o) => o.status === 'draft').map((o) => o.customer_id)).toEqual([cust(a.d, 'Mama Achieng').id]);
    expect(cust(a.d, 'Mama Achieng').phone).toBe('254722111222');
    const sw = chat(['Mama Achieng amelipa mia mbili', 'anadaiwa ngapi?', 'mkumbushe']);
    expect(sw.all.map((s) => s.tool)).toEqual(['record_payment', 'find_customer', 'draft_reminders']);
    expect(sw.all.every((s) => s.lang === 'sw')).toBe(true);
  });
  it('several tasks in one breath are all done', () => {
    const a = chat(['Sold 3 mangoes and 2 avocados, then remind me to buy ice tomorrow at 5am, and add Mama Rose as a customer 0711 222 333']);
    expect(a.all.map((s) => s.tool)).toEqual(['record_sale', 'book_event', 'add_customer']);
    expect(eventsFor(a.d, as().actor).some((e) => e.title === 'Buy ice' && e.starts_on === '2026-11-25' && e.start_time === '05:00')).toBe(true);
    expect(cust(a.d, 'Mama Rose').phone).toBe('254711222333');
  });
  it('one sentence with "and" that is one task is not cut', () => {
    expect(chat(['Remember that Mama Achieng likes ripe mangoes and buys them on Monday']).d.memories.at(-1)!.text).toBe('Mama Achieng likes ripe mangoes and buys them on Monday');
    expect(chat(['Sold 3 mangoes and 2 avocados cash']).all).toHaveLength(1);
  });
  it('what it talked about is forgotten after ten minutes', () => {
    const t = talkTurn(demo, 'Tell me about Mama Achieng', { focus: {} }, as());
    const late = talkTurn(t.data, 'remind her', t.talk, { ...as(), now: new Date(now.getTime() + 11 * 60_000) });
    expect(late.said[0]!.text).not.toContain('Mama Achieng');
  });
  it('remembers for good, tells it back with the customer, and forgets when asked', () => {
    const a = chat(['Remember that Shiku pays on Fridays', 'what do you know about Shiku?', 'tell me about Shiku', 'forget that']);
    expect(a.all[1]!.text).toContain('Shiku pays on Fridays');
    expect(a.all[2]!.text).toContain('Shiku pays on Fridays');
    expect(a.d.memories.filter((m) => !m.deleted_at)).toHaveLength(demo.memories.length);
  });
  it('answers its own questions with a word: which one, whose box, what PIN, when', () => {
    expect(chat(['Add Juma as a seller', '4321']).last.fx?.pin?.pin).toBe('4321');
    expect(chat(['Add Juma as a seller', 'four three two one']).last.fx?.pin?.pin).toBe('4321');
    expect(chat(['Close the day', '4500', 'Asha']).d.cash_sessions.at(-1)!.staff_id).toBe(staff(demo, 'Asha').id);
    expect(chat(['Remind me to call Wakulima', 'tomorrow at 3pm']).last.tool).toBe('book_event');
    expect(chat(['Start selling strawberries', '30']).d.price_items.at(-1)).toMatchObject({ price_kes: 30, label: 'Strawberry' });
  });
  it('a yes with nothing asked writes nothing', () => { expect(chat(['yes']).d).toBe(demo); });
});

describe('M-Pesa records itself, and the agent asks what was bought', () => {
  const SMS = (code: string, amount: string, who = 'GRACE WANJIRU 254712345678') => `${code} Confirmed.on 24/11/26 at 12:58 PM Ksh${amount} received from ${who}. New Account balance is Ksh5,200.00`;
  it('keeps the name, the code, the money and the time, and asks', () => {
    const a = chat([SMS('TLK4X8Y2Z1', '200.00')]);
    const t = a.d.mpesa_txns.find((x) => x.provider_tx_id === 'TLK4X8Y2Z1')!;
    expect(t).toMatchObject({ payer_name: 'Grace Wanjiru', amount_kes: 200, tx_time: '2026-11-24T09:58:00.000Z', status: 'unmatched' });
    expect(a.last.text).toContain('What did they buy?');
    expect(a.last.chips!.length).toBeGreaterThan(0);
  });
  it('"mangoes" is enough: the number follows from the money', () => {
    const a = chat([SMS('TLK4X8Y2Z1', '200.00'), 'mangoes']);
    const t = a.d.mpesa_txns.find((x) => x.provider_tx_id === 'TLK4X8Y2Z1')!;
    const s = a.d.sales.find((x) => x.id === t.matched_id)!;
    expect(t).toMatchObject({ status: 'matched', matched_type: 'sale' });
    expect(s).toMatchObject({ amount_kes: 200, mpesa_status: 'confirmed', mpesa_txn_id: t.id });
    expect(a.d.sale_lines.filter((l) => l.sale_id === s.id).map((l) => [l.label, l.qty_items])).toEqual([['Mango heap of 4', 2]]);
    expect(a.last.text).toContain('Next: KSh 200 from Peris Demo');
  });
  it('while a payment waits, every other sentence still does its own work', () => {
    const other: Array<[string, string]> = [['Nimeuza fungu mbili za embe', 'record_sale'], ['Sold two heaps of mango cash', 'record_sale'], ['mwambie Mama Achieng kwamba embe zimefika', 'message_customer'], ['Asha asiuze kwa deni', 'set_permission'], ['Six mangoes spoiled', 'record_spoilage'], ['How many mangoes are left?', 'get_stock'], ['Bought 2 crates of mangoes for 3000', 'record_purchase'], ['mark down the mangoes to 20', 'mark_down'], ['remind me to buy mangoes tomorrow at 5am', 'book_event']];
    for (const [text, tool] of other) expect(interpret(text, { ...knownOf(demo, as()), focus: { txn: 'TLK4X8Y2Z1', at: now.getTime() } }).call.tool, text).toBe(tool);
    for (const text of ['mangoes', 'embe', 'two heaps of mango', 'she bought mangoes', 'it was for bananas and 2 mangoes', 'alinunua embe', 'fungu mbili za embe', 'zilikuwa ndizi']) expect(interpret(text, { ...knownOf(demo, as()), focus: { txn: 'TLK4X8Y2Z1', at: now.getTime() } }).call.tool, text).toBe('describe_payment');
    for (const text of ['it was for his debt', 'deni lake', "Baba Kevin's debt"]) expect(interpret(text, { ...knownOf(demo, as()), focus: { txn: 'TLK4X8Y2Z1', at: now.getTime() } }).call.tool, text).toBe('match_payment');
  });
  it('another price than the tiles is asked about, then written as it was paid', () => {
    const a = chat([SMS('TLK4X8Y2Z1', '200.00'), 'it was three mangoes', 'yes']);
    expect(a.all[1]!.text).toContain('paid KSh 200');
    expect(liveSales(a.d.sales).pop()!.amount_kes).toBe(200);
    expect(a.d.sale_lines.slice(-1)[0]).toMatchObject({ qty_items: 3, line_kes: 200 });
  });
  it('a button writes the same thing, and undo gives the payment back', () => {
    const a = chat([SMS('TLK4X8Y2Z1', '200.00')]);
    const b = runCall(a.d, a.last.chips![0]!.call!, a.talk, { ...as(), now: new Date(now.getTime() + 9000) });
    expect(b.data.mpesa_txns.find((x) => x.provider_tx_id === 'TLK4X8Y2Z1')!.status).toBe('matched');
    const u = undoLast(b.data, { ...as().actor, now: new Date(now.getTime() + 12_000).toISOString() }).data;
    expect(u.mpesa_txns.find((x) => x.provider_tx_id === 'TLK4X8Y2Z1')!.status).toBe('unmatched');
    expect(liveSales(u.sales)).toHaveLength(liveSales(demo.sales).length);
  });
  it('money from someone who owes goes to the debt by itself, and can be taken back when it was for fruit', () => {
    const c = cust(demo, 'Mama Achieng');
    const a = chat([SMS('TLK4X8Y2Z3', '300.00', `MAMA ACHIENG ${c.phone}`)]);
    expect(a.d.mpesa_txns.at(-1)).toMatchObject({ matched_type: 'debt', matched_id: c.id });
    const b = runCall(a.d, { tool: 'reopen_payment', args: { code: 'TLK4X8Y2Z3' } }, a.talk, { ...as(), now: new Date(now.getTime() + 9000) });
    expect(balances(b.data.credit_ledger).get(c.id)).toBe(balances(demo.credit_ledger).get(c.id));
    expect(b.said[0]!.text).toContain('What did they buy?');
  });
  it('a sale already tapped is confirmed without a question', () => {
    const a = chat(['Sold two heaps of mango M-Pesa', SMS('TLK4X8Y2Z4', '200.00').replace('12:58 PM', '1:00 PM')]);
    expect(a.last.text).not.toContain('What did they buy');
    expect(liveSales(a.d.sales).pop()!.mpesa_status).toBe('confirmed');
  });
  it('guesses only what comes out even', () => {
    for (const amount of [80, 100, 130, 200, 650]) for (const g of guessItems(demo, { amount_kes: amount, phone: '', payer_name: 'X', tx_time: now.toISOString() }, 'en')) {
      expect(g.items.reduce((s, i) => { const t = demo.price_items.find((x) => x.id === i.price_item_id)!; return s + (i.money ?? (i.qty ?? 1) * t.price_kes); }, 0)).toBe(amount);
    }
  });
});

describe('customers who come back', () => {
  it('knows who comes most, what they take, and when a gift is due', () => {
    const f = customerFacts(demo, today);
    expect(f[0]!.customer.name).toBe('Mama Achieng');
    expect(f[0]!.level).toBe('star');
    expect(f[0]!.ready).toBe(true);
    expect(f.filter((x) => x.ready)).toHaveLength(1);
    expect(f[0]!.usual.length).toBeGreaterThan(0);
  });
  it('a gift starts the count again, and leaves the stock as given away', () => {
    const a = chat(['Give Mama Achieng a gift']);
    const f = customerFacts(a.d, today).find((x) => x.customer.name === 'Mama Achieng')!;
    expect(f.ready).toBe(false);
    expect(f.to_go).toBeGreaterThan(0);
    expect(a.d.stock_moves.some((m) => m.kind === 'give' && m.reason === 'gift')).toBe(true);
    expect(chat(['Give Shiku a gift']).last.confirm).toBeTruthy();
  });
  it('notices someone who keeps paying and is not in the list', () => { expect(newFaces(demo, today)[0]!.name).toBe('Grace Wanjiru'); });
});

describe('it speaks first', () => {
  it('payments first, then the rest, each once and with a button', () => {
    const list = nudges(demo, now, 'en', as().actor);
    expect(list.slice(0, 3).map((n) => n.kind)).toEqual(['payment', 'payment', 'payment']);
    expect(new Set(list.map((n) => n.key)).size).toBe(list.length);
    for (const kind of ['reward', 'face', 'birthday', 'licence', 'debt'] as const) expect(list.some((n) => n.kind === kind)).toBe(true);
    for (const n of list) { expect(n.title).toBeTruthy(); expect(`${n.title}${n.body}`).not.toMatch(/undefined|NaN|null/); }
  });
  it('every button of every message does what it says', () => {
    for (const lang of ['en', 'sw'] as const) for (const n of nudges(demo, new Date('2026-11-24T17:30:00Z'), lang, as().actor)) for (const x of n.chips) {
      if (!x.call) continue;
      const r = runCall(demo, x.call, { focus: n.focus ?? {} }, { ...as('owner', lang), now: new Date('2026-11-24T17:30:00Z') });
      expect(r.said[0]!.tool ?? r.said[0]!.confirm?.tool, `${n.key}: ${x.label}: ${r.said[0]!.text}`).toBeTruthy();
    }
  });
  it('a reason that is gone takes its message away', () => {
    const t = waitingPayments(demo)[0]!;
    const d = runCall(demo, { tool: 'set_aside_payment', args: { code: t.provider_tx_id } }, { focus: {} }, as()).data;
    expect(nudges(d, now, 'en', as().actor).some((n) => n.key === `pay:${t.id}`)).toBe(false);
  });
  it('a seller hears of payments, never of money that is the owner\'s', () => {
    const list = nudges(demo, now, 'en', as('seller').actor);
    expect(list.some((n) => n.kind === 'payment')).toBe(true);
    expect(list.some((n) => ['debt', 'licence', 'price', 'supplier', 'odd', 'sell'].includes(n.kind))).toBe(false);
    expect(nudges(demo, now, 'en', as('delivery').actor)).toEqual([]);
  });
  it('asks for the cash at closing time, and the answer closes the day', () => {
    const c = { ...as('seller'), now: new Date('2026-11-24T17:20:00Z') };
    const n = nudges(demo, c.now, 'en', c.actor).find((x) => x.kind === 'close')!;
    const t = talkTurn(demo, 'there is 4,000', { focus: {}, next: n.next }, c);
    expect(t.data.cash_sessions.length).toBe(demo.cash_sessions.length + 1);
  });
});

describe('the staff and what each may do', () => {
  it('a switch said is a switch set, in both directions', () => {
    const a = chat(["Don't let Asha sell on credit"]);
    expect(canUser(staff(a.d, 'Asha'), 'debt_record')).toBe(false);
    expect(canUser(staff(a.d, 'Asha'), 'sell')).toBe(true);
    const b = chat(["Don't let Asha sell on credit", 'let her sell on credit']);
    expect(staff(b.d, 'Asha').permissions).toEqual({});
    // The agent itself obeys it from then on.
    const s = staff(a.d, 'Asha');
    const t = talkTurn(a.d, 'Mama Achieng took 2 heaps of mango on credit', { focus: {} }, { actor: { id: s.id, role: 'seller', kind: 'staff', permissions: s.permissions }, lang: 'en', now });
    expect(t.data.credit_ledger).toHaveLength(a.d.credit_ledger.length);
  });
  it('what is the owner\'s alone is never given away', () => {
    for (const x of ['Let Asha see profit', 'Let Asha change the settings', 'Allow Asha to see the expenses']) { const a = chat([x]); expect(a.d).toBe(demo); expect(a.last.text).toContain('only an owner'); }
  });
  it('nobody but the owner reaches the owner\'s tools', () => {
    for (const [text, tool] of SENTENCES) if (TOOLS[tool]!.who.length === 1) { const a = chat([text], as('seller')); expect(a.d.staff, text).toBe(demo.staff); expect(a.d.businesses, text).toBe(demo.businesses); expect(a.d.expenses, text).toBe(demo.expenses); expect(a.d.price_items, text).toBe(demo.price_items); }
  });
  it('switching someone off asks first', () => {
    expect(staff(chat(['Switch off Brian']).d, 'Brian').active).toBe(true);
    expect(staff(chat(['Switch off Brian', 'yes']).d, 'Brian').active).toBe(false);
  });
});

describe('everything new can be taken back', () => {
  const put: Array<[string[], (d: FruitData) => unknown]> = [
    [['Remind me to buy ice every Monday at 5am'], (d) => d.calendar_events.filter((e) => !e.deleted_at).length], [['Cancel the knives alarm', 'yes'], (d) => d.calendar_events.filter((e) => !e.deleted_at).length], [['Move the knives to Thursday'], (d) => d.calendar_events.map((e) => e.starts_on)], [['Done with the juice machine'], (d) => d.calendar_events.map((e) => e.done_dates.length)],
    [['Remember that Shiku pays on Fridays'], (d) => d.memories.filter((e) => !e.deleted_at).length], [["Don't let Asha sell on credit"], (d) => d.staff.map((s) => canUser(s, 'debt_record'))], [["Set Baba Kevin's limit to 2000"], (d) => d.customers.map((c) => c.credit_limit_kes)], [['We close at 9'], (d) => biz(d).opening_hours],
    [['Every 8 visits get a free banana'], (d) => biz(d).settings.rewards], [['Mangoes are now 35 each', 'yes'], (d) => d.price_items.map((p) => p.price_kes)], [['Record 500 for transport'], (d) => d.expenses.filter((e) => !e.deleted_at).length],
  ];
  it.each(put)('%s', (lines, look) => {
    const a = chat(lines);
    expect(look(a.d)).not.toEqual(look(demo));
    expect(look(chat(['undo'], as(), a.d).d)).toEqual(look(demo));
  });
});

describe('the calendar by speaking', () => {
  it('books, moves, answers and cancels', () => {
    const a = chat(['Remind me to call Kamau on Friday at 2pm', 'make it 3', 'move it to Saturday', 'what is on my calendar on Saturday?', 'cancel it']);
    expect(a.all.map((s) => s.tool)).toEqual(['book_event', 'move_event', 'move_event', 'list_events', 'cancel_event']);
    expect(a.all[2]!.text).toContain('at 15:00');
    expect(a.all[3]!.text).toContain('Call Kamau');
  });
  it('what is booked for a person rings on their phone, and staff book only for themselves', () => {
    const e = chat(['Remind Asha to open the stall tomorrow at 6']).d.calendar_events.at(-1)!;
    expect(e.staff_id).toBe(staff(demo, 'Asha').id);
    expect(chat(['Remind me to sweep tomorrow at 6'], as('seller')).d.calendar_events.at(-1)!.staff_id).toBe(as('seller').actor.id);
    expect(addDays(today, 1)).toBe(e.starts_on);
  });
});
