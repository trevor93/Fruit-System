// The care plan inside a client's own app: what is due, the pay button, the notice after a missed payment, and the locked
// screen. One file, no packages, the same in every client app. The source is portal/client-app/naim-care.js in the company
// repository; change it there, then copy it into the apps (scripts/copy-client-app.mjs).
//
//   const care = naimCare({ name: 'Duka System', mark: '/icon.svg', look: {…}, lang: () => 'en', records: () => download() })
//   care.who('owner' | 'staff' | null)   who is signed in; nothing shows and nothing is asked until someone is
//   care.hold(true | false)              step aside for something that may not wait (an alarm that rings), then come back
//   care.place(element | null)           where the line about a payment goes; without it, the top of the page
//
// What the app runs on (28 Dec 2026): the founder switches a client's AI subscription, database or VPS off in NAIM COMMAND
// → Client apps, and on again when it is paid. The app keeps working; what needs that service stops.
//   care.services()                      { ai, db, vps }: true unless switched off; the same object until one changes
//   care.agent()                         may the assistant answer? It needs the AI subscription and the VPS
//   care.subscribe(fn)                   called when a switch changes; returns the function that stops it
//   care.paused(element)                 shows there why the assistant is off (made to be a React ref)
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
    bar_due: (m, when) => `Care plan: ${m} is due ${when}`, bar_missed: (m) => `Care plan: ${m} is not paid yet`,
    bar_notice: (m, d) => `Please pay ${m} by ${d}`, bar_locks: (d) => `The app locks on ${d}.`,
    bar_staff: 'There is a message for the owner. Please ask them to open the app.', bar_paid: (m) => `${m} received. Thank you.`,
    h_due: 'Your care plan is due', p_due: (when) => `Please pay ${when}.`,
    h_missed: 'A payment was missed', p_missed: 'Please pay it today, or message us if something is wrong.',
    p_notice: (by, locks) => `Please pay by ${by}. If it is still unpaid, the app locks on ${locks} at 6:00 AM, and opens again by itself as soon as you pay.`,
    h_locked: 'The app is locked until the care plan is paid', p_locked: 'It opens by itself as soon as M-Pesa confirms the payment. Everything you saved is safe.',
    h_staff: 'The app is locked for now', p_staff: 'It opens by itself when the owner pays the care plan. Everything you saved is safe.',
    total: 'To pay', earlier: (n) => `${n} earlier`, week: (d) => `Week of ${d}`,
    pay: 'Pay now', pay_full: (m) => `Pay ${m} with M-Pesa`, pay_staff: 'Send the request to the owner’s phone', again: 'Send it again', sending: 'Sending the prompt…',
    to: (n) => `The prompt goes to the phone ending ${n}.`,
    h_wait: 'Check the phone', p_wait: (n) => `Enter your M-Pesa PIN on the phone ending ${n}. This page follows by itself.`, p_wait_staff: 'The owner’s phone is asking for the M-Pesa PIN. This page follows by itself.',
    cancelled: 'The prompt was cancelled on the phone. Nothing was paid.', timeout: 'Nobody answered the prompt. Nothing was paid.', failed: 'M-Pesa did not complete the payment.', short: 'There was not enough money in M-Pesa.', pin: 'The M-Pesa PIN was not right.',
    error: 'M-Pesa did not accept the prompt. Try again in a minute.', soon: 'A prompt was just sent. Wait a few seconds, then try again.', hour: 'That is four prompts this hour. Wait a little, or message us on WhatsApp.', day: 'That is ten prompts today. Message us on WhatsApp and we will help you pay.',
    offline: 'No internet. Connect, then try again.', nothing: 'Nothing is due any more.',
    h_paid: 'Paid. Thank you.', h_open: 'Paid. The app is open.', code: (c) => `M-Pesa ${c}`, receipt: 'Download the receipt', slip: 'Receipt', done: 'Done', enter: 'Open the app', later: 'Later', close: 'Close',
    off_h: (a) => `${a} is off for now`, off_p: (l) => `It starts again by itself once ${l.join(' and ')} ${l.length > 1 ? 'are' : 'is'} paid.`, off_ai: 'the AI subscription', off_vps: 'the server it runs on (VPS)', off_rest: 'Everything else in the app works.',
    db_h: 'The database is off for now.', db_why: 'The database is off until it is paid.', db_p: 'Keep working: what you write is saved on this device.',
    records: 'Download my records', help: 'Message us', hello: (n) => `Hello Naim Automation Systems, this is about the care plan of ${n}.`,
  },
  sw: {
    today: 'leo', by: (d) => `kabla ya ${d} kuisha`, at6: 'saa 12 asubuhi',
    bar_due: (m, when) => `Malipo ya huduma: ${m}, lipa ${when}`, bar_missed: (m) => `Malipo ya huduma: ${m} bado hayajalipwa`,
    bar_notice: (m, d) => `Tafadhali lipa ${m} kabla ya ${d} kuisha`, bar_locks: (d) => `App itafungwa ${d}.`,
    bar_staff: 'Kuna ujumbe wa mwenye biashara. Tafadhali mwambie afungue app.', bar_paid: (m) => `${m} zimepokelewa. Asante.`,
    h_due: 'Malipo ya huduma yamefika', p_due: (when) => `Tafadhali lipa ${when}.`,
    h_missed: 'Kuna malipo ambayo hayajaingia', p_missed: 'Tafadhali lipa leo, au tutumie ujumbe kama kuna tatizo.',
    p_notice: (by, locks) => `Tafadhali lipa kabla ya ${by} kuisha. Yasipolipwa, app itafungwa ${locks} saa 12 asubuhi, na itafunguka yenyewe mara tu ukilipa.`,
    h_locked: 'App imefungwa hadi malipo ya huduma yaingie', p_locked: 'Itafunguka yenyewe mara tu M-Pesa ikithibitisha malipo. Rekodi zako zote ziko salama.',
    h_staff: 'App imefungwa kwa sasa', p_staff: 'Itafunguka yenyewe mwenye biashara akilipa huduma. Rekodi zote ziko salama.',
    total: 'Jumla ya kulipa', earlier: (n) => `${n} za awali`, week: (d) => `Wiki ya ${d}`,
    pay: 'Lipa sasa', pay_full: (m) => `Lipa ${m} kwa M-Pesa`, pay_staff: 'Tuma ombi kwenye simu ya mwenye biashara', again: 'Tuma tena', sending: 'Tunatuma ombi…',
    to: (n) => `Ombi litaenda kwenye simu inayoishia ${n}.`,
    h_wait: 'Angalia simu', p_wait: (n) => `Weka PIN yako ya M-Pesa kwenye simu inayoishia ${n}. Ukurasa huu utaendelea wenyewe.`, p_wait_staff: 'Simu ya mwenye biashara inaomba PIN ya M-Pesa. Ukurasa huu utaendelea wenyewe.',
    cancelled: 'Ombi limeghairiwa kwenye simu. Hakuna kilicholipwa.', timeout: 'Hakuna aliyejibu ombi. Hakuna kilicholipwa.', failed: 'M-Pesa haikukamilisha malipo.', short: 'Salio la M-Pesa halitoshi.', pin: 'PIN ya M-Pesa haikuwa sahihi.',
    error: 'M-Pesa haikukubali ombi. Jaribu tena baada ya dakika moja.', soon: 'Ombi limetumwa sasa hivi. Subiri kidogo, kisha ujaribu tena.', hour: 'Hayo ni maombi manne kwa saa hii. Subiri kidogo, au tutumie ujumbe WhatsApp.', day: 'Hayo ni maombi kumi leo. Tutumie ujumbe WhatsApp tukusaidie kulipa.',
    offline: 'Hakuna intaneti. Unganisha, kisha ujaribu tena.', nothing: 'Hakuna malipo yanayodaiwa tena.',
    h_paid: 'Imelipwa. Asante.', h_open: 'Imelipwa. App imefunguka.', code: (c) => `M-Pesa ${c}`, receipt: 'Pakua risiti', slip: 'Risiti', done: 'Sawa', enter: 'Fungua app', later: 'Baadaye', close: 'Funga',
    off_h: (a) => `${a} imezimwa kwa sasa`, off_p: (l) => `Itaanza tena yenyewe malipo ya ${l.join(' na ')} yakiingia.`, off_ai: 'AI', off_vps: 'seva yake (VPS)', off_rest: 'Mambo mengine yote kwenye app yanafanya kazi.',
    db_h: 'Hifadhidata imezimwa kwa sasa.', db_why: 'Hifadhidata imezimwa hadi ilipwe.', db_p: 'Endelea kufanya kazi: unachoandika kinahifadhiwa kwenye simu hii.',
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
.bar[data-tone=warn] { background: color-mix(in srgb, var(--n-warn) 14%, var(--n-card)); border-color: color-mix(in srgb, var(--n-warn) 40%, var(--n-line)) }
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

/* why the assistant is off, on the app's own page: the page's colours, not the dialogs' */
.off { display: grid; justify-items: center; gap: 8px; max-width: 420px; margin: 0 auto; padding: 32px 20px; text-align: center }
.off img { width: 56px; height: 56px; object-fit: contain; border-radius: 14px; filter: grayscale(1); opacity: .7; margin-bottom: 8px }
.off h2 { font-size: 21px; line-height: 1.25; font-weight: 650; letter-spacing: -.01em; text-wrap: balance }
.off p { opacity: .78; text-wrap: pretty }
.off .link { color: inherit; opacity: .78 }

@media (min-width: 720px) {
  dialog.sheet { inset: 0; margin: auto; width: 440px; height: fit-content; border-radius: calc(var(--n-r) + 8px); border: 1px solid var(--n-line) }
  .in { padding: 28px }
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
const PADLOCK = '<svg class="lk" viewBox="0 0 52 60" fill="none" aria-hidden="true"><path class="bow" d="M14 28V17a12 12 0 0 1 24 0v11" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><rect x="4" y="26" width="44" height="32" rx="9" fill="currentColor"/><path class="hole" d="M26 38v8" stroke="var(--n-on)" stroke-width="5" stroke-linecap="round"/></svg>'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const kes = (n) => `KES ${Math.round(n).toLocaleString('en-KE')}`
const store = { get: (k) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* private mode: this visit only */ } } }

/** `agent`: what this app calls its assistant (a function when the name follows the language). `dbLine: false`: the app says by itself that the database is off.
 *  `bills: false`: never a payment (an app showing sample data, whose PINs everybody knows); the switches still count. */
export function naimCare({ name, mark = '', look = {}, lang = () => 'en', records = null, api = PORTAL, agent = 'The assistant', dbLine = true, bills = true }) {
  let role = null, view = { stage: 'open' }, asked = false, sending = false, problem = '', held = false
  let spot = null, thanks = null, misses = 0, at = 0, timer = 0, bye = 0, drawn = '', scroll = null
  let on = { ai: true, db: true, vps: true }
  try { on = { ...on, ...JSON.parse(store.get(SERVED) || 'null') } } catch { /* not ours: everything is on */ }
  const watchers = new Set(), panels = new Set(), allOn = () => on.ai && on.db && on.vps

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
  const waiting = () => view.prompt?.status === 'pending'

  /* ---------- what the app runs on ---------- */
  function serve(next) {
    if (!next || Object.keys(on).every((k) => on[k] === (next[k] !== false))) return
    on = { ai: next.ai !== false, db: next.db !== false, vps: next.vps !== false }
    store.set(SERVED, allOn() ? null : JSON.stringify(on))
    watchers.forEach((fn) => fn())
  }
  const reason = () => { const w = W(), owner = role === 'owner'; return `${owner ? `${w.off_p([!on.ai && w.off_ai, !on.vps && w.off_vps].filter(Boolean))} ` : ''}${w.off_rest}` }
  function fill(panel) {
    const html = on.ai && on.vps ? '' : `${mark ? `<img src="${esc(mark)}" alt="">` : ''}<h2>${esc(W().off_h(helper()))}</h2><p>${reason()}</p>${role === 'owner' ? help() : ''}`
    if (panel.said !== html) { panel.said = html; panel.innerHTML = html }
  }

  /* ---------- the portal ---------- */
  async function ask(path = '', opts = {}) {
    const r = await fetch(api + path, { cache: 'no-store', signal: AbortSignal.timeout(opts.method ? 28e3 : 9e3), ...opts })
    const j = await r.json()
    if (!j.care) throw new Error(j.error || r.status)
    serve(j.services)
    return j
  }
  function take(next) {
    const before = view
    view = next
    misses = 0
    store.set(KEPT, locked() ? JSON.stringify({ view: { ...view, prompt: null, paid: null }, at: Date.now() }) : null)
    problem = ''
    const was = before.stage === 'locked'
    if (view.paid && !locked() && (was || before.prompt?.status === 'pending' || sending) && thanks?.id !== view.paid.id) thanks = { ...view.paid, opened: was }
    else if (!thanks && (view.stage === 'open' || (was && !locked()))) asked = false // nothing is due, or the office opened it
  }
  // with nobody signed in only a switch that is off is asked about: signing in may be what waits for it
  async function check() {
    if (!role && allOn()) return
    at = Date.now()
    try { const { care } = await ask(); take(bills ? care : { stage: 'open' }) } catch {
      misses++
      const kept = navigator.onLine === false && JSON.parse(store.get(KEPT) || 'null')
      if (kept && Date.now() - kept.at < DAY) view = kept.view
      else if (navigator.onLine !== false && misses > 1) view = { stage: 'open' }
    }
    draw()
    plan()
  }
  function plan() {
    clearTimeout(timer)
    if (role || !allOn()) timer = setTimeout(() => (document.hidden && !waiting() ? plan() : check()), waiting() ? 4e3 : locked() ? 60e3 : misses ? 15e3 : allOn() ? 300e3 : 60e3)
  }
  async function pay() {
    if (sending || !role || !bills) return
    asked = sending = true
    problem = ''
    draw()
    try {
      const r = await ask('/pay', { method: 'POST' })
      take(r.care)
      problem = r.ok ? '' : W()[r.code] || W().error
    } catch { problem = navigator.onLine === false ? W().offline : W().error }
    sending = false
    draw()
    plan()
  }

  /* ---------- what shows ---------- */
  const line = (l) => (view.cycle === 'month' ? day(l.from, { month: 'long', year: 'numeric' }) : view.cycle === 'week' ? W().week(day(l.from, { day: 'numeric', month: 'long' })) : day(l.from))
  function bill() {
    const w = W(), all = view.lines ?? [], more = all.length > 5 ? all.slice(0, -4) : [], rows = all.slice(more.length)
    return `<div class="bill num">${more.length ? `<div><span>${w.earlier(more.length)}</span><span>${kes(more.reduce((t, l) => t + l.price, 0))}</span></div>` : ''}${all.length > 1 ? rows.map((l) => `<div><span>${esc(line(l))}</span><span>${kes(l.price)}</span></div>`).join('') : ''}<div class="sum"><span>${all.length === 1 ? esc(line(all[0])) : w.total}</span><span class="amount">${kes(view.amount)}</span></div></div>`
  }
  function trouble() {
    const p = view.prompt, w = W()
    if (problem) return problem
    if (!p || p.status === 'pending') return ''
    return p.code === '1' ? w.short : p.code === '2001' ? w.pin : w[p.status] || w.failed
  }
  function payPart() {
    const w = W(), owner = role === 'owner', bad = trouble()
    if (waiting()) return `<div class="wait" role="status"><span class="dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span><b>${w.h_wait}</b><p>${owner ? w.p_wait(view.phone_end) : w.p_wait_staff}</p><span class="time" style="--gone:-${Math.min(90, view.prompt.age_s ?? 0)}s" aria-hidden="true"><i></i></span></div>`
    return `${bad ? `<p class="bad" role="alert">${esc(bad)}</p>` : ''}<button class="big" data-do="pay" ${sending ? 'disabled' : ''}>${sending ? w.sending : !owner ? w.pay_staff : bad ? w.again : w.pay_full(kes(view.amount))}</button>${owner ? `<p class="note">${w.to(view.phone_end)}</p>` : ''}`
  }
  const help = () => `<a class="link" target="_blank" rel="noopener" href="https://wa.me/${HELP}?text=${encodeURIComponent(W().hello(title()))}">${W().help}</a>`
  const who = () => `<div class="who">${mark ? `<img src="${esc(mark)}" alt="">` : ''}<span>${esc(title())}</span></div>`
  const receipt = (cls, say = W().receipt) => `<a class="${cls}" href="${api}/receipt/${encodeURIComponent((thanks ?? view.paid).id)}" download>${say}</a>`

  function dialogHtml() {
    const w = W(), owner = role === 'owner'
    if (thanks) return `<div class="in open">${thanks.opened ? who() : ''}<div class="text">${PADLOCK}<h1 id="t" tabindex="-1">${thanks.opened ? w.h_open : w.h_paid}</h1>${owner ? `<p class="num">${kes(thanks.amount)}${thanks.code ? ` · ${esc(w.code(thanks.code))}` : ''}</p>` : ''}</div><div class="pay"><button class="big" data-do="done">${thanks.opened ? w.enter : w.done}</button>${owner ? receipt('big plain') : ''}</div></div>`
    if (locked()) return `<div class="in">${who()}<div class="text">${PADLOCK}<h1 id="t" tabindex="-1">${owner ? w.h_locked : w.h_staff}</h1><p>${owner ? w.p_locked : w.p_staff}</p></div><div class="pay">${owner ? bill() : ''}${payPart()}<div class="links">${owner && records ? `<button class="link" data-do="records">${w.records}</button>` : ''}${help()}</div></div></div>`
    const s = view.stage, h = s === 'due' ? w.h_due : w.h_missed
    const p = s === 'notice' ? w.p_notice(day(view.pay_by), day(view.locks_on)) : s === 'due' ? w.p_due(when()) : w.p_missed
    return `<div class="in"><div class="text"><h1 id="t" tabindex="-1">${h}</h1><p>${p}</p></div><div class="pay">${bill()}${payPart()}<div class="links"><button class="link" data-do="later">${waiting() ? w.close : w.later}</button>${help()}</div></div></div>`
  }
  function barHtml() {
    const w = W(), s = view.stage, db = on.db || !dbLine ? '' : `<p><b>${role === 'owner' ? w.db_why : w.db_h}</b><small>${w.db_p}</small></p>`
    if (role === 'staff') return s === 'notice' ? `<p>${w.bar_staff}</p>` : db
    if (s === 'due' || s === 'missed' || s === 'notice') {
      const say = s === 'notice' ? `<b>${w.bar_notice(kes(view.amount), day(view.pay_by, { weekday: 'long' }))}</b><small>${w.bar_locks(day(view.locks_on))}</small>` : `<b>${s === 'due' ? w.bar_due(kes(view.amount), when()) : w.bar_missed(kes(view.amount))}</b>`
      return `<button class="say num" data-do="look" aria-haspopup="dialog">${say}</button><button class="act" data-do="pay" aria-label="${esc(w.pay_full(kes(view.amount)))}">${w.pay}</button>`
    }
    if (db) return db
    return view.paid && store.get(THANKED) !== view.paid.id ? `<p class="num"><b>${w.bar_paid(kes(view.paid.amount))}</b></p>${receipt('link', w.slip)}<button class="link" data-do="thanked">${w.close}</button>` : ''
  }

  function draw() {
    for (const p of panels) if (p.getRootNode().host.isConnected) fill(p); else panels.delete(p)
    const show = !!role && !held && (locked() || !!thanks || (asked && role === 'owner' && ['due', 'missed', 'notice'].includes(view.stage)))
    // the first opening of the day after a missed payment shows the notice by itself
    const seen = `${today()} ${view.stage} ${view.from}`
    if (!show && role === 'owner' && !held && ['missed', 'notice'].includes(view.stage) && store.get(SEEN) !== seen) { store.set(SEEN, seen); asked = true; return draw() }
    const b = !role || (locked() && !thanks) ? '' : barHtml(), d = show ? dialogHtml() : ''
    const key = `${lang()}|${b}|${d.replace(/--gone:-\d+s/, '')}`
    const home = spot ?? document.body
    if (b && barEl.parentNode !== home) home.prepend(barEl)
    if (key === drawn) return
    drawn = key
    bar.hidden = !b
    bar.dataset.tone = ['missed', 'notice'].includes(view.stage) ? 'warn' : ''
    bar.innerHTML = b
    if (!dlgEl.isConnected) document.body.append(dlgEl)
    if (!show) { if (dlg.open) dlg.close(); quiet(false); return }
    const had = dlg.open && dlg.getRootNode().activeElement?.dataset?.do
    const full = locked() || !!thanks?.opened
    dlg.className = full ? 'lock' : 'sheet'
    dlg.innerHTML = d
    if (thanks?.opened) { // the padlock is seen opening
      const inn = dlg.firstElementChild
      inn.classList.remove('open'); void inn.offsetWidth; inn.classList.add('open')
      clearTimeout(bye); bye = setTimeout(done, 7e3)
    }
    if (!dlg.open) dlg.showModal()
    ;((had && dlg.querySelector(`[data-do=${had}]`)) || dlg.querySelector('h1')).focus({ preventScroll: true })
    quiet(true)
  }
  /** The page behind does not scroll under an open screen. */
  function quiet(on) {
    const s = document.documentElement.style
    if (on && scroll === null) { scroll = s.overflow; s.overflow = 'hidden' }
    if (!on && scroll !== null) { s.overflow = scroll; scroll = null }
  }
  function done() { clearTimeout(bye); thanks = null; asked = false; draw() }

  const press = (e) => {
    const what = e.target.closest?.('[data-do]')?.dataset.do
    if (what === 'pay') void pay()
    else if (what === 'look') { asked = true; draw() }
    else if (what === 'later') { asked = false; problem = ''; draw() }
    else if (what === 'done') done()
    else if (what === 'thanked') { store.set(THANKED, view.paid.id); draw() }
    else if (what === 'records') records()
    if (thanks && e.target.closest?.('a')) clearTimeout(bye)
  }
  bar.addEventListener('click', press)
  dlg.addEventListener('click', press)
  dlg.addEventListener('cancel', (e) => { if (locked() && !thanks) e.preventDefault() })
  // the phone's back button: "later" on a notice; the locked screen comes straight back
  dlg.addEventListener('close', () => { if (held) return; if (thanks) return done(); if (locked()) { drawn = ''; draw() } else if (asked) { asked = false; drawn = ''; draw() } })
  const wake = () => { if (!document.hidden && Date.now() - at > 30e3) void check() }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', () => void check())
  if (!allOn()) void check()

  return {
    who(r) {
      if (r === role) return
      const before = role
      role = r
      if (!r) { view = { stage: 'open' }; thanks = null; asked = false; draw(); plan() } else if (!before) void check()
      else draw()
    },
    place(el) { if (el) { spot = el; draw() } },
    hold(on) { if (held === on) return; held = on; drawn = ''; draw() },
    check,
    services: () => on,
    agent: () => on.ai && on.vps,
    subscribe(fn) { watchers.add(fn); return () => watchers.delete(fn) },
    paused(el) { if (!el) return; const [host, panel] = box('<div class="off" role="status"></div>'); host.style.color = 'inherit'; el.replaceChildren(host); panels.add(panel); fill(panel) },
    why: () => `${W().off_h(helper())}. ${reason()}`,
  }
}
