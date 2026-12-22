# Fruit System — Project Status
Last updated: 2026-12-22 | Phase: 1 | Overall: 45%

## How to run (always current)
`npm install`, then `npm run demo` (a made-up month, PINs shown on the lock screen) or `npm run dev` (an empty book).
`npm run check` runs every check at the same time (types, functions, lint, unit tests, database rules, build, "no demo data in the client's build").

## Architecture snapshot
npm workspaces: `packages/shared` (pure domain logic), `apps/web` (React PWA), `netlify/functions`, `supabase/`, `agent/`, `android/`.
Live site: https://beth-water-system.netlify.app (Netlify site `beth-water-system`, deploys from `main`).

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
- [ ] P1 Schema, RLS + tests, PIN, engine (batches, FIFO), sync, mock seed ← RESUME HERE. Done: engine, PIN, demo month (108 tests). Left: migrations, RLS tests, enrolment and sync against a real Postgres.
- [ ] P2 (screens written, looked at at 360 px and 412 px with the demo month; journeys not run yet) Today, Sell (pieces, heaps, kilo keypad), Busy mode, lock screen
- [ ] P3 Buying, Stock, freshness, spoilage, markdowns
- [ ] P4 Close the day (cash + stock), buying plan
- [ ] P5 Orders, customers, rider mode, public order page
- [ ] P6 Debts, suppliers, reminders, outbox, WhatsApp links
- [ ] P7 Daraja C2B + STK (sandbox), Pochi SMS, Reconcile
- [ ] P8 Expenses, reports, compliance, printables, export
- [ ] P9 fruit-mcp, Hermes profiles, proxy, voice, briefs, offline assistant, stickers, Android
- [ ] P10 Design pass, motion, language QA, accessibility, performance, hardening, runbooks, COMPLETION_REPORT, tag v1.0.0

## Environment variables (name | purpose | mock available?)
Filled in as each phase needs them; the full list is MASTERPROMPT appendix D2.

## Known issues
- The Supabase connector is refused on `naim-local` ("You do not have permission to perform this action"), so migrations are proven on a local Postgres only (D9).

## What remains (ordered)
1. P0 to P10 above.
2. From the founder: switch the Supabase connector to `naim-local`; put the service-role key in the site's Netlify variables; add `app.naim.fruit` to the Firebase project `naim-apps`.

## Handoff note (2–4 lines, overwritten at the end of every session)
Session of 2026-12-22: read the master prompt and the Water System; the Netlify site exists and is linked to `main`.
The care payment, its notice and the lock are in the app, switched off (D24).
All screens are written and look right at 360 and 412 px. Next: P1 database (migrations, RLS tests on local Postgres), then the server functions, then the journeys. Founder answers so far: build on a local Postgres, switch Supabase later.
