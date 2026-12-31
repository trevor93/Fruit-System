// The care plan inside a client's own app: what is due, the pay button, the notice after a missed payment, and the locked
// screen. One file, no packages, the same in every client app. The source is portal/client-app/naim-care.js in the company
// repository; change it there, then copy it into the apps (scripts/copy-client-app.mjs).
//
//   const care = naimCare({ name: 'Duka System', mark: '/icon.svg', look: {…}, lang: () => 'en', records: () => download() })
//   care.who('owner' | 'staff' | null)   who is signed in; nothing shows and nothing is asked until someone is
//   care.hold(true | false)              step aside for something that may not wait (an alarm that rings), then come back; the lock never does
//   care.place(element | null)           where the line about a payment goes; without it, the top of the page
//
// What a client pays for (28 and 29 Dec 2026): a switch in NAIM COMMAND → Client apps goes off when one thing is not paid: the
// care plan, and in the Naim CRM the AI subscription, the database or the server too. The owner reads "Payment past due" in
// red, with a button that sends the M-Pesa prompt for exactly that; paid, it is on again by itself. The app keeps working;
// what needs that service stops. A care plan is paid first, then used (founder, 29 Dec 2026): the morning after an unpaid
// evening the notice shows and the assistant stops; two days later (a monthly plan: at once) the whole app locks, for
// everyone, and it sends no notification and rings no alarm until it is paid.
// Two or three of the CRM's bills open at once (the founder, 31 Dec 2026): the notice names each with its amount, and its button asks
// which to pay: one, two or all together, in one M-Pesa prompt for their exact sum. Every payment has an invoice, there before he
// pays, and a receipt once M-Pesa has confirmed it; the last ones stay in the line at the top until he closes it, three days at most.
// When only the assistant's bills are open (the AI, its server), the top of the app is one thin line that says everything else works and
// opens the whole notice at a tap; the assistant's own page shows it in full (the founder, 31 Dec 2026). The database's stays big.
//   care.services()                      { ai, db, vps }: true unless switched off; the same object until one changes
//   care.agent()                         may the assistant answer? It needs the AI subscription, the VPS and a paid care plan
//   care.locked()                        is the whole app locked? Then nothing of it may ring or notify, signed in or not
//   care.subscribe(fn)                   called when one of these changes; returns the function that stops it
//   care.paused(element)                 shows there what is past due while the assistant is off (made to be a React ref); an
//                                        unpaid care plan stands at the top of the app, and a button here opens it
//   care.why()                           the same in one sentence, for a message or a voice
//
// The portal decides everything (GET, POST /api/app/care; it knows the app by its web address) and an app that is not
// switched on in NAIM COMMAND hears "open" and shows nothing. The app keeps running behind the locked screen and nothing
// it stored is touched. No answer from the portal means open; only a phone without internet keeps the lock it last saw,
// for a day at most. The switches keep what was last heard: no answer changes nothing.
const PORTAL = 'https://client-contract-agreement.netlify.app/api/app/care'
const HELP = '254751772123' // Naim Automation Systems on WhatsApp
const KEPT = 'naim-care', SEEN = 'naim-care-seen', THANKED = 'naim-care-thanked', SERVED = 'naim-care-services'
const DAY = 864e5

const WORDS = {
  en: {
    today: 'today', by: (d) => `by ${d}`, at6: '6:00 AM',
    bar_due: (m, when) => `Care plan: ${m} is due ${when}`,
    past_h: 'Payment past due', past_p: (what, use) => `Your subscription payment is past due. Pay your overdue payment for ${what} to keep using ${use}.`,
    due_h: 'Payment due today', due_p: (what, use) => `Your subscription payment is due today. Pay for ${what} to keep using ${use}.`,
    total_is: (m) => `Total: ${m}`, total_p: 'This is the total exact amount. It covers the service payment, the 16% tax and the transaction costs.',
    past_locks: (d) => `The app locks on ${d} at 6:00 AM.`, stopped: (a) => `${a} has stopped.`, rest: (m) => `${m} more, from missed days, comes with your next payments in small parts.`, past_locked: 'The app is locked. It opens by itself as soon as M-Pesa confirms the payment, and everything you saved is safe.',
    ai: ['AI subscription', 'AI Subscription'], db: ['Supabase database subscription', 'Supabase Database'], vps: ['server hosting', 'Server Hosting'], use_db: 'the Naim database',
    c_day: ['daily care plan service', 'Daily Care Plan Service'], c_week: ['weekly care plan service', 'Weekly Care Plan Service'], c_month: ['monthly care plan service', 'Monthly Care Plan Service'], c_care: ['care plan service', 'Care Plan Service'],
    pay_for: (what) => `Pay for ${what}`,
    past_n: (n) => `${n} payments past due`, due_n: (n) => `${n} payments due today`, open_n: (n) => `${n} payments to pay`, and: 'and',
    many_p: (what, use) => `Your subscription payments are past due. Pay for ${what} to keep using ${use}.`, many_due: (what, use) => `Your subscription payments are due. Pay for ${what} to keep using ${use}.`,
    since: (d) => `Due since ${d}`, is_today: 'Due today', is_off: 'Not paid', pick_h: 'What do you want to pay?', pick_p: (n) => `Tick one${n > 2 ? ', two or all of them' : ' or both'}. One M-Pesa prompt comes for the exact total.`, pick_all: (n) => (n > 2 ? `All ${n} together` : 'Both together'), pick_none: 'Tick a payment first',
    paid_for: (what) => `For ${what}.`, invoice: 'See the invoice', inv: 'Invoice',
    bar_staff: 'There is a message for the owner. Please ask them to open the app.', bar_paid: (m) => `${m} received. Thank you.`,
    h_due: 'Your care plan is due', p_due: (when) => `Please pay ${when}.`,
    h_staff: 'The app is locked for now', p_staff: 'It opens by itself when the owner pays the care plan. Everything you saved is safe.',
    total: 'To pay', earlier: (n) => `${n} earlier`, week: (d) => `Week of ${d}`, month: (d) => `Month from ${d}`,
    pay: 'Pay now', pay_full: (m) => `Pay ${m} with M-Pesa`, pay_staff: 'Send the request to the owner’s phone', sending: 'Sending the prompt…',
    to: (n) => `The M-Pesa prompt goes to the phone ending ${n}.`,
    h_wait: 'Check the phone', p_wait: (n) => `Enter your M-Pesa PIN on the phone ending ${n}. This page follows by itself.`, p_wait_staff: 'The owner’s phone is asking for the M-Pesa PIN. This page follows by itself.',
    cancelled: 'The prompt was cancelled on the phone. Nothing was paid.', timeout: 'Nobody answered the prompt. Nothing was paid.', failed: 'M-Pesa did not complete the payment.', short: 'There was not enough money in M-Pesa.', pin: 'The M-Pesa PIN was not right.',
    error: 'M-Pesa did not accept the prompt. Try again in a minute.', soon: 'A prompt was just sent. Wait a few seconds, then try again.', hour: 'That is four prompts this hour. Wait a little, or message us on WhatsApp.', day: 'That is ten prompts today. Message us on WhatsApp and we will help you pay.',
    offline: 'No internet. Connect, then try again.', nothing: 'Nothing is due any more.',
    h_paid: 'Paid. Thank you.', h_open: 'Paid. The app is open.', code: (c) => `M-Pesa ${c}`, receipt: 'Download the receipt', slip: 'Receipt', done: 'Done', enter: 'Open the app', later: 'Later', close: 'Close',
    thin: (a) => `${a} is paused.`, thin_due: (a) => `${a}: payment due today.`, thin_p: 'Everything else works.', thin_pay: (m) => `Pay ${m}`,
    na_h: (a) => `${a} is not available right now`, na_p: 'Everything else in the app works. The owner can see more in the app.', na_care: 'It comes back by itself as soon as the care plan is paid.', see: 'See the payment',
    records: 'Download my records', help: 'Message us', hello: (n) => `Hello Naim Automation Systems, this is about the care plan of ${n}.`,
  },
  sw: {
    today: 'leo', by: (d) => `kabla ya ${d} kuisha`, at6: 'saa 12 asubuhi',
    bar_due: (m, when) => `Malipo ya huduma: ${m}, lipa ${when}`,
    past_h: 'Malipo yamechelewa', past_p: (what, use) => `Malipo yako yamepita tarehe yake. Lipa deni la ${what} ili uendelee kutumia ${use}.`,
    due_h: 'Malipo ni leo', due_p: (what, use) => `Malipo yako yanatakiwa leo. Lipa ${what} ili uendelee kutumia ${use}.`,
    total_is: (m) => `Jumla: ${m}`, total_p: 'Hiki ndicho kiasi kamili. Kinajumuisha malipo ya huduma, kodi ya 16% na gharama za muamala.',
    past_locks: (d) => `App itafungwa ${d} saa 12 asubuhi.`, stopped: (a) => `${a} imesimama.`, rest: (m) => `${m} nyingine, za siku ulizokosa, zitakuja na malipo yajayo kwa sehemu ndogo.`, past_locked: 'App imefungwa. Itafunguka yenyewe mara tu M-Pesa ikithibitisha malipo, na rekodi zako zote ziko salama.',
    ai: ['AI', 'AI'], db: ['hifadhidata ya Supabase', 'hifadhidata ya Supabase'], vps: ['seva', 'seva'], use_db: 'hifadhidata',
    c_day: ['huduma ya kila siku', 'huduma ya kila siku'], c_week: ['huduma ya kila wiki', 'huduma ya kila wiki'], c_month: ['huduma ya kila mwezi', 'huduma ya kila mwezi'], c_care: ['huduma', 'huduma'],
    pay_for: (what) => `Lipa ${what}`,
    past_n: (n) => `Malipo ${n} yamechelewa`, due_n: (n) => `Malipo ${n} ni leo`, open_n: (n) => `Malipo ${n} ya kulipa`, and: 'na',
    many_p: (what, use) => `Malipo yako yamepita tarehe yake. Lipa ${what} ili uendelee kutumia ${use}.`, many_due: (what, use) => `Malipo yako yamefika. Lipa ${what} ili uendelee kutumia ${use}.`,
    since: (d) => `Tangu ${d}`, is_today: 'Leo', is_off: 'Haijalipwa', pick_h: 'Unataka kulipa nini?', pick_p: (n) => `Chagua moja${n > 2 ? ', mawili au yote' : ' au yote mawili'}. Ombi moja la M-Pesa litakuja kwa jumla kamili.`, pick_all: (n) => `Yote ${n === 2 ? 'mawili' : n === 3 ? 'matatu' : n} pamoja`, pick_none: 'Chagua malipo kwanza',
    paid_for: (what) => `Kwa ${what}.`, invoice: 'Ona ankara', inv: 'Ankara',
    bar_staff: 'Kuna ujumbe wa mwenye biashara. Tafadhali mwambie afungue app.', bar_paid: (m) => `${m} zimepokelewa. Asante.`,
    h_due: 'Malipo ya huduma yamefika', p_due: (when) => `Tafadhali lipa ${when}.`,
    h_staff: 'App imefungwa kwa sasa', p_staff: 'Itafunguka yenyewe mwenye biashara akilipa huduma. Rekodi zote ziko salama.',
    total: 'Jumla ya kulipa', earlier: (n) => `${n} za awali`, week: (d) => `Wiki ya ${d}`, month: (d) => `Mwezi kuanzia ${d}`,
    pay: 'Lipa sasa', pay_full: (m) => `Lipa ${m} kwa M-Pesa`, pay_staff: 'Tuma ombi kwenye simu ya mwenye biashara', sending: 'Tunatuma ombi…',
    to: (n) => `Ombi la M-Pesa litaenda kwenye simu inayoishia ${n}.`,
    h_wait: 'Angalia simu', p_wait: (n) => `Weka PIN yako ya M-Pesa kwenye simu inayoishia ${n}. Ukurasa huu utaendelea wenyewe.`, p_wait_staff: 'Simu ya mwenye biashara inaomba PIN ya M-Pesa. Ukurasa huu utaendelea wenyewe.',
    cancelled: 'Ombi limeghairiwa kwenye simu. Hakuna kilicholipwa.', timeout: 'Hakuna aliyejibu ombi. Hakuna kilicholipwa.', failed: 'M-Pesa haikukamilisha malipo.', short: 'Salio la M-Pesa halitoshi.', pin: 'PIN ya M-Pesa haikuwa sahihi.',
    error: 'M-Pesa haikukubali ombi. Jaribu tena baada ya dakika moja.', soon: 'Ombi limetumwa sasa hivi. Subiri kidogo, kisha ujaribu tena.', hour: 'Hayo ni maombi manne kwa saa hii. Subiri kidogo, au tutumie ujumbe WhatsApp.', day: 'Hayo ni maombi kumi leo. Tutumie ujumbe WhatsApp tukusaidie kulipa.',
    offline: 'Hakuna intaneti. Unganisha, kisha ujaribu tena.', nothing: 'Hakuna malipo yanayodaiwa tena.',
    h_paid: 'Imelipwa. Asante.', h_open: 'Imelipwa. App imefunguka.', code: (c) => `M-Pesa ${c}`, receipt: 'Pakua risiti', slip: 'Risiti', done: 'Sawa', enter: 'Fungua app', later: 'Baadaye', close: 'Funga',
    thin: (a) => `${a} imesimama kwa sasa.`, thin_due: (a) => `${a}: malipo ni leo.`, thin_p: 'Mengine yote yanafanya kazi.', thin_pay: (m) => `Lipa ${m}`,
    na_h: (a) => `${a} haipatikani kwa sasa`, na_p: 'Mambo mengine yote kwenye app yanafanya kazi. Mwenye biashara anaweza kuona zaidi kwenye app.', na_care: 'Itarudi yenyewe mara tu huduma ikilipwa.', see: 'Ona malipo',
    records: 'Pakua rekodi zangu', help: 'Tuandikie', hello: (n) => `Habari Naim Automation Systems, ni kuhusu huduma ya ${n}.`,
  },
}

const CSS = `
:host { --n-bg: var(--care-bg, #0d1114); --n-card: var(--care-card, #161c20); --n-line: var(--care-line, #2a343a); --n-ink: var(--care-ink, #eef2f3); --n-dim: var(--care-dim, #a3b0b6);
  --n-go: var(--care-go, #3db37e); --n-on: var(--care-on, #06140d); --n-warn: var(--care-warn, #f2b705); --n-r: var(--care-radius, 14px); --n-ease: cubic-bezier(.16, 1, .3, 1);
  display: block; color: var(--n-ink); font-size: 16px; line-height: 1.5; font-weight: 400; letter-spacing: 0; text-align: left; -webkit-font-smoothing: antialiased }
* { box-sizing: border-box; margin: 0 }
[hidden] { display: none !important }
h1, .amount { font-family: var(--care-head, inherit) }
.num { font-variant-numeric: tabular-nums }
button, .link { font: inherit; color: inherit; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent }
button { border: 0; background: none; padding: 0 }
:focus-visible { outline: 2px solid var(--n-go); outline-offset: 3px; border-radius: 6px }
::selection { background: color-mix(in srgb, var(--n-go) 40%, transparent) }

.bar { display: flex; align-items: center; justify-content: center; gap: 12px; padding: calc(8px + env(safe-area-inset-top)) 16px 8px; background: var(--n-card); border-bottom: 1px solid var(--n-line); font-size: 14px; line-height: 1.35 }
/* past due: the founder's own notice (29 Dec 2026), the same red in every app and theme */
.past { --n-bg: #3c0e0e; --n-card: #4f1818; --n-line: #743030; --n-ink: #ee8f91; --n-dim: #ee8f91; --n-go: #fff; --n-on: #161413; --n-warn: #ffb9b0; background: var(--n-bg); color: var(--n-ink) }
.past .big { border-radius: 999px; font-weight: 500 }
.bar.past { display: block; padding: calc(18px + env(safe-area-inset-top)) 18px 18px; border: 0; font-size: 16px; line-height: 1.45 }
.bar.thin { display: flex; padding: calc(4px + env(safe-area-inset-top)) 16px 4px; font-size: 14px; line-height: 1.35; justify-content: space-between }
.thin .say { flex: 1; min-height: 44px; text-align: left; color: inherit }
.thin .act { flex: none; min-height: 36px; white-space: nowrap }
.fold { display: block; margin: 12px auto 0 }
.due { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; max-width: 1120px; margin: 0 auto; text-align: left }
.due > svg { width: 25px; height: 25px; margin-top: 1px }
.due h2 { font: inherit; font-size: 19px; line-height: 1.35; font-weight: 600; letter-spacing: -.005em }
.one { grid-column: 1 / -1; display: grid; gap: 14px }
.one + .one { margin-top: 14px; padding-top: 18px; border-top: 1px solid var(--n-line) }
.say2 { display: grid; gap: 8px; padding-left: 39px }
.say2 > p { text-wrap: pretty }
.total { font-size: 14px }
.total b { display: block; font-size: 18px; font-weight: 600 }
.one .act2 { display: grid; gap: 10px }
.one .act2 .link { justify-self: center }
.rows { display: grid; margin: 2px 0 4px }
.rows div { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 9px 0; border-top: 1px solid var(--n-line) }
.rows div:first-child { border-top: 0 }
.rows b { font-weight: 600 }
.rows small, .opt small { display: block; font-size: 13.5px; font-weight: 400; opacity: .82 }
.rows span + b { white-space: nowrap }
.card .rows { margin-left: -39px } /* a narrow card: the names keep one line */

/* which payments: one, two or all of them together */
.pick { display: grid; border: 1px solid var(--n-line); border-radius: var(--n-r); padding: 0; background: var(--n-card); overflow: hidden }
.opt { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 14px; min-height: 62px; padding: 10px 16px; cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; transition: background .18s }
.opt + .opt { border-top: 1px solid var(--n-line) }
.opt:has(:checked) { background: color-mix(in srgb, var(--n-go) 12%, transparent) }
.opt b { font-weight: 600 }
.opt > b { font-size: 17px; white-space: nowrap }
.opt.all { min-height: 52px }
.opt input { appearance: none; -webkit-appearance: none; display: grid; place-content: center; width: 24px; height: 24px; margin: 0; border: 2px solid var(--n-dim); border-radius: 7px; cursor: pointer; transition: background .16s, border-color .16s }
.opt input::before { content: ''; width: 13px; height: 13px; background: var(--n-on); clip-path: polygon(14% 47%, 0 62%, 40% 98%, 100% 21%, 85% 8%, 39% 68%); transform: scale(0); transition: transform .2s var(--n-ease) }
.opt input:checked { background: var(--n-go); border-color: var(--n-go) }
.opt input:checked::before { transform: scale(1) }
.card { border-radius: calc(var(--n-r) + 4px); padding: 22px 20px }
.bar p { flex: 0 1 auto; min-width: 0 }
.bar .say { text-align: left; min-height: 44px }
.bar b { font-weight: 600; display: block }
.bar small { color: var(--n-dim); font-size: 13px }
.bar .act { flex: none; min-height: 44px; padding: 0 18px; border-radius: 999px; background: var(--n-go); color: var(--n-on); font-weight: 600; transition: transform .16s var(--n-ease) }
.bar .act:active { transform: scale(.97) }
.bar .quiet { background: none; color: var(--n-ink); border: 1px solid var(--n-line) }

dialog { border: 0; padding: 0; color: var(--n-ink); background: var(--n-bg); max-width: none; max-height: none; overscroll-behavior: contain }
dialog::backdrop { background: rgb(0 0 0 / .62) }
dialog.sheet { position: fixed; inset: auto 0 0; width: 100%; max-height: 92dvh; overflow-y: auto; border-radius: calc(var(--n-r) + 10px) calc(var(--n-r) + 10px) 0 0; border: 1px solid var(--n-line); border-bottom: 0 }
dialog.sheet[open] { animation: up .42s var(--n-ease) }
dialog.lock { position: fixed; inset: 0; width: 100%; height: 100%; overflow-y: auto }
dialog.lock[open] { animation: in .3s var(--n-ease) }
@keyframes up { from { transform: translateY(40px); opacity: 0 } }
@keyframes in { from { opacity: 0 } }

.in { display: grid; gap: 24px; padding: 24px 20px calc(20px + env(safe-area-inset-bottom)) }
.lock .in { min-height: 100%; max-width: 480px; margin: 0 auto; padding-top: calc(24px + env(safe-area-inset-top)); grid-template-rows: auto 1fr auto }
.who { display: flex; align-items: center; gap: 12px; font-weight: 600 }
.who img { width: 36px; height: 36px; object-fit: contain; border-radius: 9px }
.lock .text { align-self: end }
.text { display: grid; gap: 8px }
h1:focus { outline: 0 }
h1 { font-size: 26px; line-height: 1.16; font-weight: 700; letter-spacing: -.02em; text-wrap: balance }
.lock h1 { font-size: 32px }
.text p { color: var(--n-dim); max-width: 46ch; text-wrap: pretty }

.lk { width: 52px; height: 60px; color: var(--n-go); margin-bottom: 12px; overflow: visible }
.lk .bow { transform-box: fill-box; transform-origin: 100% 100%; transition: transform .7s var(--n-ease) .12s }
.open .lk .bow { transform: translateY(-5px) rotate(24deg) }
.lk .hole { transition: opacity .3s }
.open .lk .hole { opacity: .35 }

.pay { display: grid; gap: 12px }
.bill { background: var(--n-card); border: 1px solid var(--n-line); border-radius: var(--n-r); padding: 4px 16px }
.bill div { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 8px 0; color: var(--n-dim); font-size: 15px }
.bill div + div { border-top: 1px solid var(--n-line) }
.bill .sum { color: var(--n-ink); font-weight: 600 }
.bill .sum .amount { font-size: 24px; line-height: 1.1; font-weight: 700; letter-spacing: -.02em }
.big { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 56px; padding: 12px 20px; border-radius: var(--n-r); background: var(--n-go); color: var(--n-on); font-weight: 600; font-size: 17px; line-height: 1.25; text-align: center; text-decoration: none; transition: transform .16s var(--n-ease), opacity .2s }
.big:active { transform: scale(.98) }
.big:disabled { opacity: .55; cursor: default }
.plain { background: none; color: var(--n-ink); border: 1px solid var(--n-line) }
.note { color: var(--n-dim); font-size: 14px; text-align: center; text-wrap: balance }
.bad { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: var(--n-r); font-size: 15px; background: color-mix(in srgb, var(--n-warn) 13%, var(--n-card)); border: 1px solid color-mix(in srgb, var(--n-warn) 38%, var(--n-line)) }
.links { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 20px }
.link { display: inline-flex; align-items: center; min-height: 44px; color: var(--n-dim); font-size: 14.5px; text-decoration: underline; text-underline-offset: 4px; text-decoration-color: color-mix(in srgb, currentColor 45%, transparent) }
.link:hover { color: var(--n-ink) }

.wait { display: grid; justify-items: center; gap: 6px; padding: 22px 20px 0; background: var(--n-card); border: 1px solid var(--n-line); border-radius: var(--n-r); text-align: center; overflow: hidden }
.wait b { font-size: 18px; font-weight: 600 }
.wait p { color: var(--n-dim); font-size: 15px; max-width: 34ch; text-wrap: pretty }
.dots { display: flex; gap: 12px; margin-bottom: 10px }
.dots i { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--n-go); animation: key 2.4s infinite }
.dots i:nth-child(2) { animation-delay: .25s } .dots i:nth-child(3) { animation-delay: .5s } .dots i:nth-child(4) { animation-delay: .75s }
@keyframes key { 0%, 12% { background: transparent } 20%, 72% { background: var(--n-go) } 84%, 100% { background: transparent } }
.time { width: calc(100% + 40px); height: 3px; margin-top: 18px; background: var(--n-line) }
.time i { display: block; height: 100%; background: var(--n-go); transform-origin: 0 50%; animation: time 90s linear both; animation-delay: var(--gone, 0s) }
@keyframes time { from { transform: scaleX(1) } to { transform: scaleX(0) } }

/* staff: the assistant is not there, on the app's own page and in its colours */
.off { display: grid; justify-items: center; gap: 8px; max-width: 420px; margin: 0 auto; padding: 32px 20px; text-align: center }
.off img { width: 56px; height: 56px; object-fit: contain; border-radius: 14px; filter: grayscale(1); opacity: .7; margin-bottom: 8px }
.off h2 { font-size: 21px; line-height: 1.25; font-weight: 650; letter-spacing: -.01em; text-wrap: balance }
.off p { opacity: .78; text-wrap: pretty }
.off .link { color: inherit; opacity: .78 }

@media (min-width: 720px) {
  dialog.sheet { inset: 0; margin: auto; width: 440px; height: fit-content; border-radius: calc(var(--n-r) + 8px); border: 1px solid var(--n-line) }
  .in { padding: 28px }
}
@media (min-width: 720px) {
  .bar .one { grid-template-columns: 1fr minmax(270px, 340px); align-items: center; gap: 28px }
}
@media (min-width: 900px) {
  .lock .in { max-width: 1000px; grid-template: auto 1fr / 1.05fr 1fr; column-gap: 72px; padding: 40px }
  .lock .who { grid-column: 1 / -1 }
  .lock .text, .lock .pay { align-self: center; padding-bottom: 76px }
  .lock h1 { font-size: 42px; line-height: 1.08 }
  .lock .text { gap: 14px }
  .lock .text p { font-size: 17px }
}
@media (max-height: 620px) and (max-width: 899px) { .lk { width: 36px; height: 42px; margin-bottom: 4px } .lock h1 { font-size: 26px } .in { gap: 16px } }
@media (prefers-reduced-motion: reduce) { *, *::before { animation-duration: .01ms !important; transition-duration: .01ms !important } .time i { animation: none } .dots i { animation: none; background: var(--n-go) } }
@media print { :host { display: none } }
`
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M8 9V6.5a4 4 0 0 1 8 0V9"/><rect x="3" y="9" width="18" height="12.5" rx="2.5"/><path d="M12 15v.6" stroke-width="2.6" stroke-linecap="round"/></svg>'
const PADLOCK = '<svg class="lk" viewBox="0 0 52 60" fill="none" aria-hidden="true"><path class="bow" d="M14 28V17a12 12 0 0 1 24 0v11" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><rect x="4" y="26" width="44" height="32" rx="9" fill="currentColor"/><path class="hole" d="M26 38v8" stroke="var(--n-on)" stroke-width="5" stroke-linecap="round"/></svg>'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const kes = (n) => `KES ${Math.round(n).toLocaleString('en-KE')}`
const store = { get: (k) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* private mode: this visit only */ } } }

/** `agent`: what this app calls its assistant (a function when the name follows the language). `bills: false`: no payment comes
 *  by itself (an app showing sample data, whose PINs everybody knows); one the founder switched off by hand still shows. */
export function naimCare({ name, mark = '', look = {}, lang = () => 'en', records = null, api = PORTAL, agent = 'The assistant', bills = true }) {
  // `sending` and `problem` belong to one payment: 'care', 'ai', 'db' or 'vps'
  let role = null, view = { stage: 'open' }, asked = false, sending = '', problem = {}, held = false, wide = false
  let spot = null, thanks = null, misses = 0, at = 0, timer = 0, bye = 0, drawn = '', scroll = null
  // `picking`: the bills he ticks, while he chooses; `settled`: the last bills M-Pesa confirmed; `papers`: what an invoice's address ends with
  let picking = null, settled = null, papers = ''
  let on = { ai: true, db: true, vps: true }, dues = [], stop = '' // `stop`: what an unpaid care plan stopped, 'notice' (the assistant) or 'locked' (everything)
  try { const kept = JSON.parse(store.get(SERVED) || 'null'); on = { ...on, ...kept?.on }; dues = kept?.dues ?? []; stop = kept?.stop ?? '' } catch { /* not ours: everything is on */ }
  const watchers = new Set(), panels = new Set(), allOn = () => on.ai && on.db && on.vps && !stop
  const keep = () => store.set(SERVED, allOn() ? null : JSON.stringify({ on, stop, dues: dues.map((d) => ({ ...d, prompt: null })) }))

  const box = (tag) => {
    const el = document.createElement('naim-care'), root = el.attachShadow({ mode: 'open' })
    for (const [k, v] of Object.entries(look)) el.style.setProperty(`--care-${k}`, v)
    root.innerHTML = `<style>${CSS}</style>${tag}`
    return [el, root.lastElementChild]
  }
  const [barEl, bar] = box('<div class="bar" role="region" aria-live="polite" hidden></div>')
  const [dlgEl, dlg] = box('<dialog aria-labelledby="t"></dialog>')

  const title = () => (typeof name === 'function' ? name() : name), helper = () => (typeof agent === 'function' ? agent() : agent)
  const W = () => WORDS[lang() === 'sw' ? 'sw' : 'en']
  const day = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang() === 'sw' ? 'sw-KE' : 'en-GB', { ...o, timeZone: 'UTC' })
  const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10)
  const when = () => (!view.due_by || view.due_by <= today() ? W().today : W().by(day(view.due_by)))
  const locked = () => view.stage === 'locked'
  const owner = () => role === 'owner', past = () => ['missed', 'notice', 'locked'].includes(view.stage)
  /** One payment: the care plan's view, or the bill behind a switch that is off. */
  const bill = (k) => (k === 'care' ? view : dues.find((d) => d.service === k) ?? {})
  const pending = (k) => bill(k).prompt?.status === 'pending', waiting = () => ['care', 'ai', 'db', 'vps'].some(pending)

  /* ---------- what the app runs on ---------- */
  function serve(next, bills, last) {
    if (!next) return
    settled = last ?? null
    // a prompt that was on the phone, and its bill is gone: paid (one prompt may have been for several)
    const paid = dues.filter((d) => d.prompt?.status === 'pending' && next[d.service] !== false && !bills?.some((b) => b.service === d.service)), was = on
    dues = bills ?? []
    if (paid.length) {
      const id = paid[0].prompt.id
      thanks = { id: id ?? `${paid[0].service} ${Date.now()}`, amount: paid.reduce((t, d) => t + d.amount, 0), what: paid.map((d) => d.service), slip: !!id, code: settled?.id === id ? settled?.code : null }
      picking = null
    }
    if (picking) picking = dues.length > 1 ? new Set([...picking].filter((k) => dues.some((d) => d.service === k))) : null
    on = { ai: next.ai !== false, db: next.db !== false, vps: next.vps !== false }
    keep()
    if (Object.keys(on).every((k) => on[k] === was[k])) on = was // the same object until one changes
    else watchers.forEach((fn) => fn())
  }
  function halt() {
    const next = ['notice', 'locked'].includes(view.stage) ? view.stage : ''
    if (next === stop) return
    stop = next
    keep()
    watchers.forEach((fn) => fn())
  }
  const agentOff = () => [...(stop ? ['care'] : []), ...['ai', 'vps'].filter((k) => !on[k])]
  function fill(panel) {
    const off = agentOff(), bills = off.filter((k) => k !== 'care'), html = !off.length ? '' : owner() && bills.length ? `<div class="past card">${dueHtml(dues.length > 1 ? billed() : bills)}</div>` : `<div class="off">${mark ? `<img src="${esc(mark)}" alt="">` : ''}<h2>${esc(W().na_h(helper()))}</h2><p>${owner() ? W().na_care : W().na_p}</p>${owner() ? `<button class="link" data-do="look">${W().see}</button>` : ''}</div>`
    const key = html.replace(/--gone:-\d+s/, '')
    if (panel.said !== key) { panel.said = key; panel.innerHTML = html }
  }

  /* ---------- the portal ---------- */
  async function ask(path = '', opts = {}) {
    const r = await fetch(api + path, { cache: 'no-store', signal: AbortSignal.timeout(opts.method ? 28e3 : 9e3), ...opts })
    const j = await r.json()
    if (!j.care) throw new Error(j.error || r.status)
    if (j.papers) papers = j.papers
    serve(j.services, j.dues, j.paid)
    return j
  }
  function take(next) {
    const before = view
    view = next
    misses = 0
    store.set(KEPT, locked() ? JSON.stringify({ view: { ...view, prompt: null, paid: null }, at: Date.now() }) : null)
    problem = {}
    halt()
    const was = before.stage === 'locked'
    if (view.paid && !view.paid.old && !locked() && (was || before.prompt?.status === 'pending' || sending === 'care') && thanks?.id !== view.paid.id) thanks = { ...view.paid, opened: was }
    else if (!thanks && (view.stage === 'open' || (was && !locked()))) asked = false // nothing is due, or the office opened it
  }
  // with nobody signed in only a switch that is off is asked about: signing in may be what waits for it
  async function check() {
    if (!role && allOn()) return
    at = Date.now()
    try { const { care } = await ask(); take(bills || care.by_hand || view.by_hand ? care : { stage: 'open' }) } catch {
      misses++
      const kept = navigator.onLine === false && JSON.parse(store.get(KEPT) || 'null')
      if (kept && Date.now() - kept.at < DAY) view = kept.view
      else if (navigator.onLine !== false && misses > 1) view = { stage: 'open' }
      if (kept || misses > 1) halt()
    }
    draw()
    plan()
  }
  function plan() {
    clearTimeout(timer)
    if (role || !allOn()) timer = setTimeout(() => (document.hidden && !waiting() ? plan() : check()), waiting() ? 4e3 : locked() ? 60e3 : misses ? 15e3 : allOn() ? 300e3 : 60e3)
  }
  /** The M-Pesa prompt for one payment, for exactly what it is. The care plan's shows its screen; a bill's stays where it was pressed. */
  async function pay(k = 'care', what = k) {
    if (sending || !role || !what) return
    sending = k
    if (k === 'care') asked = true
    problem = {}
    draw()
    try {
      const r = await ask(`/pay${k === 'care' ? '' : `/${what}`}`, { method: 'POST' })
      take(r.care)
      problem = r.ok ? {} : { [k]: W()[r.code] || W().error }
    } catch { problem = { [k]: navigator.onLine === false ? W().offline : W().error } }
    sending = ''
    draw()
    plan()
  }

  /* ---------- what shows ---------- */
  const line = (l) => (view.cycle === 'month' || view.cycle === 'week' ? W()[view.cycle](day(l.from, { day: 'numeric', month: 'long' })) : day(l.from))
  function lines() {
    const w = W(), all = view.lines ?? [], more = all.length > 5 ? all.slice(0, -4) : [], rows = all.slice(more.length)
    return `<div class="bill num">${more.length ? `<div><span>${w.earlier(more.length)}</span><span>${kes(more.reduce((t, l) => t + l.price, 0))}</span></div>` : ''}${all.length > 1 ? rows.map((l) => `<div><span>${esc(line(l))}</span><span>${kes(l.price)}</span></div>`).join('') : ''}<div class="sum"><span>${all.length === 1 ? esc(line(all[0])) : w.total}</span><span class="amount">${kes(view.amount)}</span></div></div>`
  }
  function trouble(k) {
    const p = bill(k).prompt, w = W()
    if (problem[k]) return problem[k]
    if (!p || p.status === 'pending') return ''
    return p.code === '1' ? w.short : p.code === '2001' ? w.pin : w[p.status] || w.failed
  }
  /** What one payment is called, [in a sentence, on its button]. */
  const named = (k) => W()[k === 'care' ? `c_${view.cycle ?? 'care'}` : k]
  function payPart(k = 'care') {
    const w = W(), b = bill(k), bad = trouble(k)
    if (pending(k)) return waitPart(b)
    // no phone or no amount on the agreement yet: we are asked instead
    if (!b.amount || !b.phone_end) return help('big')
    return `${badPart(bad)}<button class="big" data-do="pay" data-for="${k}" ${sending ? 'disabled' : ''}>${sending === k ? w.sending : !owner() ? w.pay_staff : k === 'care' && !past() ? w.pay_full(kes(b.amount)) : w.pay_for(named(k)[1])}</button>${owner() ? `<p class="note num">${k === 'care' ? `${kes(b.amount)}. ` : ''}${w.to(b.phone_end)}</p>` : ''}`
  }
  /** Two or three of the CRM's bills at once: which, since when and how much, and one button that asks which of them he pays. */
  const billed = () => dues.slice().sort((a, b) => (a.due_on < b.due_on ? -1 : 1)).map((d) => d.service)
  const and = (l) => l.join(', ').replace(/, ([^,]+)$/, ` ${W().and} $1`), sum = (l) => l.reduce((t, k) => t + bill(k).amount, 0)
  const sinceOf = (k) => (isToday(k) ? W().is_today : bill(k).due_on && bill(k).due_on <= today() ? W().since(day(bill(k).due_on, { day: 'numeric', month: 'long' })) : W().is_off)
  const onPhone = () => billed().filter(pending)
  const invoice = (what, say = W().invoice) => (papers && owner() ? `<a class="link" href="${api}/invoice/${what}${esc(papers)}" download>${say}</a>` : '')
  const waitPart = (b) => { const w = W(); return `<div class="wait" role="status"><span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span><b>${w.h_wait}</b><p>${owner() ? w.p_wait(b.phone_end) : w.p_wait_staff}</p><span class="time" style="--gone:-${Math.min(90, b.prompt.age_s ?? 0)}s" aria-hidden="true"><i></i></span></div>` }
  const badPart = (say) => (say ? `<p class="bad" role="alert">${esc(say)}</p>` : '')
  const manyBad = () => problem.bills || billed().map(trouble).find(Boolean)
  const manyText = () => { const w = W(), l = billed(); return w[l.some(isToday) ? 'many_due' : 'many_p'](and(l.map((k) => named(k)[0])), and([...(l.some((k) => k !== 'db') ? [esc(helper())] : []), ...(l.includes('db') ? [w.use_db] : [])])) }
  function manyHtml() {
    const w = W(), list = billed(), wait = onPhone()
    return `<div class="one"><div class="say2"><p>${manyText()}</p><div class="rows num">${list.map((k) => `<div><span><b>${named(k)[1]}</b><small>${sinceOf(k)}</small></span><b>${kes(bill(k).amount)}</b></div>`).join('')}</div><p class="total"><b class="num">${w.total_is(kes(sum(list)))}</b> ${w.total_p}</p></div><div class="act2">${wait.length ? waitPart(bill(wait[0])) : `${badPart(manyBad())}<button class="big" data-do="pick" aria-haspopup="dialog">${w.pay}</button><p class="note num">${w.to(bill(list[0]).phone_end)}</p>${invoice(list.join())}`}</div></div>`
  }
  function pickHtml() {
    const w = W(), list = billed(), wait = onPhone(), got = list.filter((k) => picking.has(k)), row = (doing, k, name, small, amount, ticked) => `<label class="opt${k ? '' : ' all'}"><input type="checkbox" data-do="${doing}" ${k ? `data-for="${k}"` : ''} ${ticked ? 'checked' : ''}><span><b>${name}</b>${small ? `<small>${small}</small>` : ''}</span><b class="num">${kes(amount)}</b></label>`
    if (wait.length) return `<div class="in"><div class="text"><h1 id="t" tabindex="-1" class="num">${kes(sum(wait))}</h1><p>${w.paid_for(and(wait.map((k) => named(k)[1])))}</p></div><div class="pay">${waitPart(bill(wait[0]))}<div class="links"><button class="link" data-do="unpick">${w.close}</button>${help()}</div></div></div>`
    return `<div class="in"><div class="text"><h1 id="t" tabindex="-1">${w.pick_h}</h1><p>${w.pick_p(list.length)}</p></div><div class="pay"><div class="pick">${list.map((k) => row('tick', k, named(k)[1], sinceOf(k), bill(k).amount, picking.has(k))).join('')}${row('all', '', w.pick_all(list.length), '', sum(list), got.length === list.length)}</div>${badPart(manyBad())}<button class="big num" data-do="paypicked" ${sending || !got.length ? 'disabled' : ''}>${sending === 'bills' ? w.sending : got.length ? w.pay_full(kes(sum(got))) : w.pick_none}</button><p class="note num">${w.to(bill(list[0]).phone_end)}</p><div class="links"><button class="link" data-do="unpick">${w.later}</button>${got.length ? invoice(got.join()) : ''}${help()}</div></div></div>`
  }

  /** "Payment past due", what for, and its button: once for everything there is to pay. A bill of the CRM says its total and what is in it. */
  const isToday = (k) => k !== 'care' && bill(k).stage === 'due'
  const pastText = (k) => W()[isToday(k) ? 'due_p' : 'past_p'](named(k)[0], esc(k === 'care' ? title() : k === 'db' ? W().use_db : helper()))
  /** Under the care plan's words: the assistant that stopped, the day the app locks, and what is still to come from missed days. */
  const after = () => `${view.stage === 'notice' ? ` ${esc(W().stopped(helper()))}` : ''}${view.locks_on ? ` ${W().past_locks(day(view.locks_on))}` : ''}${more()}`
  const more = () => (view.rest ? ` <span class="num">${W().rest(kes(view.rest))}</span>` : '')
  const total = (k) => (k === 'care' || !bill(k).amount ? '' : `<p class="total"><b class="num">${W().total_is(kes(bill(k).amount))}</b> ${W().total_p}</p>`)
  const headOf = (list) => (list.length > 1 ? W()[list.every(isToday) ? 'due_n' : list.some(isToday) ? 'open_n' : 'past_n'](list.length) : list.every(isToday) ? W().due_h : W().past_h)
  const dueHtml = (list) => `<div class="due">${LOCK}<h2>${headOf(list)}</h2>${(dues.length > 1 && list.some((k) => k !== 'care') ? [...list.filter((k) => k === 'care'), 'many'] : list).map((k) => (k === 'many' ? manyHtml() : `<div class="one"><div class="say2"><p>${pastText(k)}${k === 'care' ? after() : ''}</p>${total(k)}</div><div class="act2">${payPart(k)}${pending(k) || !bill(k).amount ? '' : invoice(k)}</div></div>`)).join('')}</div>`
  const help = (cls = 'link') => `<a class="${cls}" target="_blank" rel="noopener" href="https://wa.me/${HELP}?text=${encodeURIComponent(W().hello(title()))}">${W().help}</a>`
  const who = () => `<div class="who">${mark ? `<img src="${esc(mark)}" alt="">` : ''}<span>${esc(title())}</span></div>`
  /** The receipt or the invoice of a payment M-Pesa confirmed. */
  const slip = (p, cls, kind = 'receipt', say = W()[kind]) => `<a class="${cls}" href="${api}/${kind}/${encodeURIComponent(p.id)}" download>${say}</a>`
  const thanked = (id) => (store.get(THANKED) || '').split(',').includes(id)
  /** The last payments, for the line at the top: his bills' and the care plan's, each until he closes it or its thank-you. */
  const news = () => (thanks ? null : [settled, view.paid].find((p) => p && (p.slip || !p.old) && !thanked(p.id)))
  const close = (id) => store.set(THANKED, [id, ...(store.get(THANKED) || '').split(',')].filter(Boolean).slice(0, 6).join())

  function dialogHtml() {
    const w = W(), s = view.stage
    if (thanks) return `<div class="in open">${thanks.opened ? who() : ''}<div class="text">${PADLOCK}<h1 id="t" tabindex="-1">${thanks.opened ? w.h_open : w.h_paid}</h1>${owner() ? `<p class="num">${kes(thanks.amount)}${thanks.code ? ` · ${esc(w.code(thanks.code))}` : ''}</p>${thanks.what?.length ? `<p>${w.paid_for(and(thanks.what.map((k) => named(k)[1])))}</p>` : ''}` : ''}</div><div class="pay"><button class="big" data-do="done">${thanks.opened ? w.enter : w.done}</button>${owner() && thanks.slip ? `${slip(thanks, 'big plain')}<div class="links">${slip(thanks, 'link', 'invoice')}</div>` : ''}</div></div>`
    if (locked()) return `<div class="in">${who()}<div class="text">${PADLOCK}<h1 id="t" tabindex="-1">${owner() ? w.past_h : w.h_staff}</h1><p>${owner() ? `${pastText('care')} ${w.past_locked}${more()}` : w.p_staff}</p></div><div class="pay">${owner() && view.lines?.length > 1 ? lines() : ''}${payPart()}<div class="links">${owner() && records ? `<button class="link" data-do="records">${w.records}</button>` : ''}${careInvoice()}${help()}</div></div></div>`
    if (picking && dues.length > 1) return pickHtml()
    return `<div class="in"><div class="text"><h1 id="t" tabindex="-1">${s === 'due' ? w.h_due : w.past_h}</h1><p>${s === 'due' ? `${w.p_due(when())}${more()}` : `${pastText('care')}${after()}`}</p></div><div class="pay">${s === 'due' || view.lines?.length > 1 ? lines() : ''}${payPart()}<div class="links"><button class="link" data-do="later">${pending('care') ? w.close : w.later}</button>${careInvoice()}${help()}</div></div></div>`
  }
  const careInvoice = () => (view.amount ? invoice('care') : '')
  /** The line at the top of the app, and whether it is a payment that is past due. The assistant's own page already shows its bills. */
  function barHtml() {
    const w = W(), s = view.stage
    if (!owner()) return [s === 'notice' ? `<p>${w.bar_staff}</p>` : '', false]
    const shown = [...panels].some((p) => p.getRootNode().host.getBoundingClientRect().height > 0), off = agentOff(), list = [...(past() ? ['care'] : []), ...(dues.length > 1 ? (shown && off.some((k) => k !== 'care') ? [] : billed()) : ['db', 'ai', 'vps'].filter((k) => (!on[k] || bill(k).service) && !(shown && off.includes(k))))]
    // only the assistant's own bills (the AI, its server): one thin line, because everything else works; a tap opens it in full (founder, 31 Dec 2026)
    if (list.length && list.every((k) => k === 'ai' || k === 'vps')) {
      if (!wide) return [`<button class="say" data-do="wide" aria-expanded="false"><b>${esc(w[off.length ? 'thin' : 'thin_due'](helper()))}</b> ${w.thin_p}</button><button class="act num" data-do="wide">${w.thin_pay(kes(sum(list)))}</button>`, 'thin']
      return [`${dueHtml(list)}<button class="link fold" data-do="narrow">${w.close}</button>`, true]
    }
    if (list.length) return [dueHtml(list), true]
    if (s === 'due') return [`<button class="say num" data-do="look" aria-haspopup="dialog"><b>${w.bar_due(kes(view.amount), when())}</b></button><button class="act" data-do="pay" aria-label="${esc(w.pay_full(kes(view.amount)))}">${w.pay}</button>`, false]
    const p = news()
    return [p ? `<p class="num"><b>${w.bar_paid(kes(p.amount))}</b></p>${p.slip ? `${slip(p, 'link', 'receipt', w.slip)}${slip(p, 'link', 'invoice', w.inv)}` : ''}<button class="link" data-do="thanked">${w.close}</button>` : '', false]
  }

  function draw() {
    for (const p of panels) if (p.getRootNode().host.isConnected) fill(p); else panels.delete(p)
    const show = !!role && (!held || locked()) && (locked() || !!thanks || (picking && owner() && dues.length > 1) || (asked && owner() && ['due', 'missed', 'notice'].includes(view.stage)))
    // the first opening of the day after a missed payment shows the notice by itself
    const seen = `${today()} ${view.stage} ${view.from}`
    if (!show && owner() && !held && ['missed', 'notice'].includes(view.stage) && store.get(SEEN) !== seen) { store.set(SEEN, seen); asked = true; return draw() }
    const [b, red] = !role || (locked() && !thanks) ? ['', false] : barHtml(), d = show ? dialogHtml() : ''
    const key = `${lang()}|${b}|${d}`.replace(/--gone:-\d+s/g, '')
    const home = spot ?? document.body
    if (b && barEl.parentNode !== home) home.prepend(barEl)
    if (key === drawn) return
    drawn = key
    bar.hidden = !b
    bar.className = red === 'thin' ? 'bar past thin' : red ? 'bar past' : 'bar'
    bar.innerHTML = b
    if (!dlgEl.isConnected) document.body.append(dlgEl)
    if (!show) { if (dlg.open) dlg.close(); quiet(false); return }
    const was = dlg.open && dlg.getRootNode().activeElement?.dataset, had = was && was.do && `[data-do=${was.do}]${was.for ? `[data-for=${was.for}]` : ''}`
    const full = locked() || !!thanks?.opened
    dlg.className = `${full ? 'lock' : 'sheet'}${owner() && (past() || picking) && !thanks ? ' past' : ''}`
    dlg.innerHTML = d
    if (thanks?.opened) { // the padlock is seen opening
      const inn = dlg.firstElementChild
      inn.classList.remove('open'); void inn.offsetWidth; inn.classList.add('open')
      clearTimeout(bye); bye = setTimeout(done, 7e3)
    }
    if (!dlg.open) dlg.showModal()
    ;((had && dlg.querySelector(had)) || dlg.querySelector('h1')).focus({ preventScroll: true })
    quiet(true)
  }
  /** The page behind does not scroll under an open screen. */
  function quiet(on) {
    const s = document.documentElement.style
    if (on && scroll === null) { scroll = s.overflow; s.overflow = 'hidden' }
    if (!on && scroll !== null) { s.overflow = scroll; scroll = null }
  }
  function done() { clearTimeout(bye); thanks = null; asked = false; picking = null; draw() }

  const press = (e) => {
    const { do: what, for: k } = e.target.closest?.('[data-do]')?.dataset ?? {}
    if (what === 'pay') void pay(k)
    else if (what === 'look') { asked = true; draw() }
    else if (what === 'wide' || what === 'narrow') { wide = what === 'wide'; draw(); bar.querySelector('button')?.focus({ preventScroll: true }) }
    else if (what === 'later') { asked = false; problem = {}; draw() }
    else if (what === 'done') { close(thanks?.id); done() }
    else if (what === 'thanked') { close(news()?.id); draw() }
    else if (what === 'pick') { picking = new Set(); problem = {}; draw() }
    else if (what === 'tick') { if (!picking.delete(k)) picking.add(k); draw() }
    else if (what === 'all') { picking = new Set(picking.size === dues.length ? [] : billed()); draw() }
    else if (what === 'paypicked') void pay('bills', billed().filter((x) => picking.has(x)).join())
    else if (what === 'unpick') { picking = null; problem = {}; draw() }
    else if (what === 'records') records()
    if (thanks && e.target.closest?.('a')) clearTimeout(bye)
  }
  bar.addEventListener('click', press)
  dlg.addEventListener('click', press)
  dlg.addEventListener('cancel', (e) => { if (locked() && !thanks) e.preventDefault() })
  // the phone's back button: "later" on a notice; the locked screen comes straight back
  dlg.addEventListener('close', () => { if (held && !locked()) return; if (thanks) return done(); if (locked()) { drawn = ''; draw() } else if (picking) { picking = null; drawn = ''; draw() } else if (asked) { asked = false; drawn = ''; draw() } })
  const wake = () => { if (!document.hidden && Date.now() - at > 30e3) void check() }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', () => void check())
  if (!allOn()) void check()

  return {
    who(r) {
      if (r === role) return
      const before = role
      role = r
      if (!r) { view = { stage: 'open' }; thanks = null; asked = false; picking = null; draw(); plan() } else if (!before) void check()
      else draw()
    },
    place(el) { if (el) { spot = el; draw() } },
    hold(on) { if (held === on) return; held = on; drawn = ''; draw() },
    check,
    services: () => on,
    agent: () => on.ai && on.vps && !stop,
    locked: () => stop === 'locked',
    subscribe(fn) { watchers.add(fn); return () => watchers.delete(fn) },
    paused(el) { if (!el) return void setTimeout(draw); const [host, panel] = box('<div role="status"></div>'); host.style.color = 'inherit'; panel.addEventListener('click', press); el.replaceChildren(host); panels.add(panel); draw() },
    why: () => (owner() && dues.length > 1 && agentOff().some((k) => k !== 'care') ? `${headOf(billed())}. ${manyText()}` : owner() && agentOff().length ? `${W().past_h}. ${pastText(agentOff()[0])}` : `${W().na_h(helper())}.`),
  }
}
