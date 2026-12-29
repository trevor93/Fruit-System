# Fruit System — Project Status
Last updated: 2026-12-29 | Phase: 2 | Overall: 65%

## How to run (always current)
`npm install`, then `npm run demo` (a made-up month, PINs shown on the lock screen) or `npm run dev` (an empty book).
`npm run check` runs every check at the same time (types, functions, lint, unit tests, database rules, build, "no demo data in the client's build").

## Architecture snapshot
npm workspaces: `packages/shared` (pure domain logic), `apps/web` (React PWA), `netlify/functions`, `supabase/`, `agent/`, `android/`.
Live site: https://beth-water-system.netlify.app (Netlify site `beth-water-system`, deploys from `main`). It shows the sample book for now (D25).
Look: the Naim design system, theme Soko, copied by `node scripts/naim-design.mjs <system's project folder>` (D27).

## Agreement checklist (section 2 rows, each [x] with evidence: command + observed result)
- [ ] Sales by piece, heap, kilo, cup, juice; cash or M-Pesa; offline (F3)
- [ ] M-Pesa: Till/Paybill automatic; Pochi by SMS; matched or in Reconcile (F8)
- [ ] Buying: crates, sacks, boxes to stock with cost, supplier, transport (F4)
- [ ] Stock by batch with freshness (F5)
- [ ] Spoilage and markdowns, with the shillings lost (F6)
- [ ] Tomorrow's buying plan (F7)
- [ ] Cash check per seller, per day (F9)
- [ ] Stock check and missing-stock alarm (F9)
- [ ] Customers, debts, polite reminders (F10)
- [ ] Suppliers and the owner's own credit (F11)
- [ ] Orders and deliveries (F12)
- [ ] Expenses (F13)
- [ ] Reports, CSV, printable statement (F14)
- [ ] Staff accounts with a PIN; only the owner sees costs, profit, settings (F1)
- [ ] Assistant: talk and it talks back (F15)
- [ ] Dawn, midday and evening briefs (F16)
- [ ] Works only for you: isolation (9.1)
- [ ] Brand files: price board, stickers, receipts, labels (F17)
- [ ] Care plan, rhythm and plan states (12.6)
- [ ] Fair use metering (9.8)
- [ ] Money actions above KSh 5,000 confirmed; everything recorded and undoable (9.9)
- [~] Late payment: notice the same day, lock 3 days later, open again once paid; data never withheld (12.6 as changed by D24). Written and switched off. Evidence: `npm run check` → PASS, 108 tests; in Chrome at 360, 390 and 1366 px on the demo build with a made-up client (company repo, `scripts/test-app-lock-browser.mjs`) → all passed. Left: a real M-Pesa payment on a real phone
- [ ] Your data: export, handover, deletion runbook (F18)
- [ ] Support: `/health` monitored, playbook (18)

## Phase progress (- [x] done (commit) / - [ ] next ← RESUME HERE)
- [x] P0 Repo, status/DECISIONS, tokens, CI, both languages, brand packs. Evidence: `npm run check` → PASS shared, functions, lint, test (108 passed), rls (no migrations yet), build (index 748 kB, 238 kB gzip).
- [ ] P1 Schema, RLS + tests, PIN, engine (batches, FIFO), sync, mock seed. WAITS for the founder (D26). Done: engine, PIN, demo month (108 tests). Left: migrations, RLS tests, enrolment and sync against a real Postgres.
- [ ] P2 ← RESUME HERE (screens redrawn with the design system and looked at at 360 px and 412 px; next: journeys 1 to 8 as Playwright tests) Today, Sell (pieces, heaps, kilo keypad), Busy mode, lock screen
- [ ] P3 Buying, Stock, freshness, spoilage, markdowns
- [ ] P4 Close the day (cash + stock), buying plan
- [ ] P5 Orders, customers, rider mode, public order page
- [ ] P6 Debts, suppliers, reminders, outbox, WhatsApp links
- [ ] P7 Daraja C2B + STK (sandbox), Pochi SMS, Reconcile
- [ ] P8 Expenses, reports, compliance, printables, export
- [ ] P9 fruit-mcp, Hermes profiles, proxy, voice, briefs, offline assistant, stickers, Android
- [ ] P10 (design pass done 23 Dec 2026: every screen, both looks. Evidence: axe-core WCAG A/AA on 23 views in both looks at 360 px → clean; no sideways overflow on the owner's screens at 360 px, five at 412 px in Kiswahili; `npm run check` → PASS shared, functions, lint, test (109 passed), rls (no migrations yet), build, demo; live site after deploy of `5442fdc`: `GET /` 200, `/api/health` ok, 22 owner screens and the lock screen opened at 360 px and 412 px → no sideways overflow, no page errors) Design pass, motion, language QA, accessibility, performance, hardening, runbooks, COMPLETION_REPORT, tag v1.0.0

## Environment variables (name | purpose | mock available?)
Filled in as each phase needs them; the full list is MASTERPROMPT appendix D2.

## Known issues
- The Supabase connector is refused on `naim-local` ("You do not have permission to perform this action"), so migrations are proven on a local Postgres only (D9).

## What remains (ordered)
1. Journeys 1 to 8 as browser tests on the sample book; the Android app on a real phone (the founder installs it); its pull-to-refresh scene; runbooks and the completion report.
2. When the founder says go (D26): the database (P1), the server functions, M-Pesa, Hermes's own profiles, and the two lines in `netlify.toml` (D25).
3. From the founder: the go for the database, with the Supabase connector switched to `naim-local`; `app.naim.fruit` in the Firebase project `naim-apps`; the original logo file (the picture given touches both edges and is 640 px wide, too small for print).

## Handoff note (2–4 lines, overwritten at the end of every session)
29 Dec 2026 (night): the care plan is paid first, then used; the agent stops with the notice and a locked app rings and notifies nothing (D69). Evidence: `npm run check` → PASS shared, functions, lint, test (535 passed, 1 new), rls, build, demo; company repo `scripts/test-app-lock-browser.mjs --app fruit=…/dist-demo`: `--part lock` 24, `--part switches` 20, all passed at phone and laptop size. Not tested: a real phone, a real payment. Rollback: branch `backup/before-care-plan-rules`.

29 Dec 2026, the founder's eight points (D59 to D68), all on the sample book, nothing connected. **Offline:** built app loaded once, then server stopped and network off: all 21 screens, a sale, the agent and a reopening worked. **Agent:** 45+ new tools, memory, live session, speaks first. **Calendar, M-Pesa, Customers** pages new. **Android 1.0.0** signed on the box, live at `/downloads/FruitSystem.apk`. Evidence: `npm run check` → PASS shared, functions, lint, test (534 passed), rls, build, demo; `android/test.sh` → 9 PASS, 0 FAIL; every screen for owner, seller and rider at 360 and 412 px without sideways overflow; axe-core clean on the new screens in both looks; the page against the app's own bridge script: 65 alarms handed over, notification, speech both ways, a shared M-Pesa message. **Not tested: a real phone** (no emulator here): install it, allow notifications, book an alarm, lock the phone. Next: P2 journeys as Playwright tests, then the database when the founder says go.

29 Dec 2026: the Fruit Agent is the raised button in the middle of the bottom bar (D57); the menu button opens what More opened. Evidence: `npm run check` → PASS; Chrome on the demo build as owner at 320 and 360 px, seller at 412 px (Kiswahili, light), rider at 360 px: the button is exactly in the middle, every tab opens its screen, every word whole, no control under the raised button on Sell's basket or the agent's page, no sideways overflow, no page errors. Not tested: a real phone. To go back: revert this commit.
29 Dec 2026: "Payment past due" in red with the M-Pesa button for the care plan (D58). Evidence: `npm run check` → PASS shared, functions, lint, test (326 passed), rls, build, demo; company repo `scripts/test-app-lock-browser.mjs --part switches --app fruit=…/dist-demo` all passed at 390, 360 and 1366 px. To see: a real M-Pesa payment on a real phone. Rollback: branch `backup/before-past-due`.

28 Dec 2026, later: the founder's switches (D56), all on today. Evidence: `npm run check` → PASS shared, functions, lint, test (326 passed), rls, build, demo; company repo `scripts/test-app-lock-browser.mjs --part switches --app fruit=…/dist-demo` → 23 PASS at 390, 360 and 1366 px. Not tested: the database switch against a real database, because there is none yet (D26). Rollback: branch `backup/before-service-switches`.

28 Dec 2026, whole-app check (the founder: "fix any other problem that you'll find"). Backup branch `backup/before-full-check-2026-12-28` (= 63dcae5). Done so far, each with tests that fail on the old code:
- Amounts told to the Fruit Agent (D41). 70 sentences tried on the old code, the wrong ones listed in `packages/shared/test/amounts.test.ts`; 80 ordinary sentences compared before and after as owner and seller → only the wording meant to change did. `npm run check` → PASS shared, functions, lint, test (163 passed), rls (no migrations yet), build, demo.
- Undo (D42): every kind of action is done, undone and compared with the book before, figure by figure (31 tests), in `packages/shared/test/undo.test.ts`; most failed on the old code. The Undo button now follows every action that can be taken back.
- Every refusal the engine can give is said in the person's language, Kiswahili included (`language.test.ts`).
- Orders, lowered prices, names and late orders (D43, D44, D46): `orders.test.ts`, 20 tests. Questions to the Fruit Agent never write (D45): `asking.test.ts`, 54 sentences; 105 everyday sentences tried by hand, the wrong ones fixed.
- Cups (D47): `cups.test.ts`. Recipes were saved without an id, so after closing and opening the app only one was left and the rest said "has no recipe yet".
- In Chrome on a test copy: all 21 screens as owner, seller and rider at 360 px in both languages → nothing wider than the screen, no error in the console; undo of an expense, a deleted expense, spoilage, a gift, a supplier payment, a debt, a debt payment, a purchase, a count, a lower price, a licence, a packed order, an order payment and a cancelled order → every figure back as it was.
- About 260 everyday sentences to the Fruit Agent, in both languages (D48, D49): `sentences.test.ts`, 21 tests, 19 failed on the version before.
- Too large amounts, half phone numbers and the report's sums (D50, D51): `limits.test.ts`. A customer's history says what was taken, with its date; a supplier's history says "Bought"; all suppliers and all of a month's expenses are listed; alerts point only to screens the person can open; the first set-up starts the PIN again after going back.
- Third round (D52 to D54): `calm.test.ts`, a seller's sales in `tools.test.ts`, the language of an answer in `sentences.test.ts`, the morning after in `limits.test.ts`. In Chrome on a test copy: 21 screens at 820 and 1366 px in both languages and at 360 px in the light look → nothing too wide, no console error; five wrong PINs lock the person out, the right one included; a full phone keeps a sale and saves it when there is room; the next day starts at zero; an M-Pesa SMS pasted confirms the waiting sale; a kilo of grapes sold at the lower price moves the report by its price and its cost; every button and field has a name for a screen reader.
- Fourth round (D55): `anyday.test.ts` runs three days of 28 kinds of action in random order (buying, selling, cups, orders, deliveries, M-Pesa, debts, counts, closing, undo) and after each one checks that Today, the report, each person's part, the week, the stock and the profit agree and that an undo brings every figure back. 8 lists run with the tests; 490 more were run once. It found the three faults of D55. 12,000 jumbled sentences to the Fruit Agent: one stopped it ("% owes ..."), fixed.
- Last look, on the newest build: 21 screens as owner, seller and rider in both languages at 360 px → no console error, nothing too wide, every figure on Today, Reports, M-Pesa and Debts adds up; a new stall set up from the first screen to its empty Today. Live (commit 3e1b483, the same `index-U1e3yGDj.js` as built here): with fruit in a customer's order the new version waited, on the lock screen it took over by itself; all 69 files the app asks for are saved on the device. Not tested: a real phone, a printer, spoken voice, flight mode on a device, and the screens behind the PIN on the live address (seen on the test copy).

28 Dec 2026: prices of fruit kept by weight are said by the kilo, and a mark-down told to the Fruit Agent now reaches the till (D40). Before, grapes said "mark down to KSh 0 each" and "grapes to 480" was saved as KSh 480 a gram, so the till kept KSh 600. Evidence: `npm run check` → PASS shared, functions, lint, test (121 passed, 1 new, which fails on the old code), rls (no migrations yet), build, demo; every answer of these tools for the 11 fruits kept by the piece compared before and after on 4 days, both languages → no change; in Chrome on the demo build at 360 and 1366 px in English and Kiswahili: advice KSh 480 a kilo, till KSh 480, below cost asks first, the Lower price sheet says the same. Not tested: a real phone. To go back: branch `backup/before-kilo-price-fix-2026-12-28`.
28 Dec 2026: the assistant's twelve chat stickers carry the real photographs, no drawn fruit or faces (D39). Evidence: `npm run check` → PASS shared, functions, lint, test (120 passed, 1 new), rls (no migrations yet), build, demo; in Chrome on the demo build at 360, 412, 820 and 1366 px, all 12 in English and Kiswahili, dark and light, as owner, seller and rider → every photo loads, the words stay inside the sticker, no sideways overflow, no page errors; a typed sale answered with Sold and "What should I sell first?" with Sell soon. Not tested: a real phone. To go back: branch `backup/before-sticker-photos-2026-12-28`.
28 Dec 2026: real photographs in place of the drawn fruits (D38), 16 pictures in `apps/web/public/fruit`. Evidence: `npm run check` → PASS shared, functions, lint, test (119 passed, 2 new), rls (no migrations yet), build, demo; both builds keep all 16 pictures for offline use; in Chrome, all 21 screens as owner at 360, 820 and 1366 px, in Kiswahili on the light look at 360 px, as seller at 412 px and as rider at 360 px, plus the order page, first setup, a new order, prices, the printed board and a tile in the basket → no missing or stretched picture, no drawn fruit left, no sideways overflow, no page errors. Not tested: a real phone, a real printer. To go back: branch `backup/before-fruit-agent-and-photos-2026-12-28`.
28 Dec 2026: the assistant is called Fruit Agent in both languages (D37); the Hermes face stays. Evidence: `npm run check` → PASS shared, functions, lint, test (117 passed), rls (no migrations yet), build, demo; in Chrome, all 21 screens as owner at 360, 820 and 1366 px in English and at 360 px in Kiswahili on the light look, as seller at 412 px and as rider at 360 px → the old name nowhere, no sideways overflow, every tab word whole. To go back: branch `backup/before-fruit-agent-and-photos-2026-12-28`.
26 Dec 2026: the sample's owner is named Beth. When the sample itself changes, raise the number beside `demo_day` in `apps/web/src/lib/store.ts`, or phones keep the old one until the next morning. Evidence: `npm run check` → PASS (117 tests); Chrome at 360 px: a phone holding the old sample shows "Beth" after the update.
26 Dec 2026, review findings: all six fixed (D31 to D36), plus a blank page after closing the day with cups left over. Evidence: `npm run check` → PASS shared, functions, lint, test (117 passed, 8 new; the 5 for saving and sync failed on the old code), rls (no migrations yet), build, demo; in Chrome at 360 px on the demo build: a sale on a full phone is still there after reopening (KSh 5,500 shown and kept), the sample book never calls the payment portal, a seller closes twice with separate results, a voice order gets `TM-1041D`, refused changes show and clear. The sync fixes are tested against a stand-in server only: there is no real one yet.
26 Dec 2026: the bottom bar is the shared Naim liquid glass bar (D30): `liquid-bar.css`, `lib/liquid-bar.ts`, `lib/liquid-bar-motion.ts` and `components/LiquidBar.tsx` are the same files in every app; this app's colours are the `.lbar` block in `index.css`. Evidence: `npm run check` → PASS shared, functions, lint, test (109 passed), rls (no migrations yet), build, demo; Chrome on the demo build at 360, 390, 820, 1366 and 1920 px, dark and light: 270 of 270 (place, whole words, every tab, a drag, the pill, no page errors); with the keyboard open the tabs step away and the assistant's text box comes down to it. Not tested: a real phone, Safari, Firefox (frosted glass there, without the bend). To go back: branch `backup/before-liquid-bar-2026-12-26`.
Session of 2026-12-23: the client's own logo, the Naim design system on every screen, and the sample book on the live site. The database waits for the founder (D26).
The care payment, its notice and the lock are in the app, switched off (D24). Next: journeys 1 to 8 as tests.
