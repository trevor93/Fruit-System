# Fruit System — Decisions

One row per call. Newest at the bottom.

| Date | Decision | Why |
|---|---|---|
| 2026-12-22 | D1. Vite PWA from the Duka System, not Next.js. | The stall lives offline-first, and the Duka engine already runs identically on the phone, the server and in tests. |
| 2026-12-22 | D2. Netlify Functions for webhooks, the assistant proxy, PIN login and briefs. | Company rule: secrets stay in Netlify. |
| 2026-12-22 | D3. Schema `fruit`, not `public`. | The system can share a Supabase project with the Hotel, Duka and Water systems, whose tables share names such as `sales` and `customers`. |
| 2026-12-22 | D4. Integer shillings, integer pieces and integer grams everywhere. | No rounding drift. Hotel modules use cents; they are converted when ported. |
| 2026-12-22 | D5. FIFO batches with a per-unit cost. | Every sale knows its margin and every spoiled piece knows its cost. |
| 2026-12-22 | D6. Two Hermes profiles per client (owner and staff). | Role limits are enforced by database identity, not by a prompt. |
| 2026-12-22 | D7. Free channels first (WhatsApp links, Telegram). | Paid channels only when the owner switches them on. |
| 2026-12-22 | D8. Section 0.1 of the master prompt wins wherever it differs. | Owner addendum of 26 November 2026: English first, black and orange, dark first, 360 px, real marks, a native Android app, stickers. |
| 2026-12-22 | D9. No migration goes to any Supabase project until the founder says the connector is switched to `naim-local`. The migrations are written here and proven on a local Postgres. | The connector sees only another project (a company database this work must not touch) and is refused on `naim-local`. The founder chose "build on, switch later". |
| 2026-12-22 | D10. The Netlify site `beth-water-system` deploys from `main`; work is pushed straight to `main`, only after `npm run check` is green. | The founder asked for it; every push deploys. |
| 2026-12-22 | D11. The company repository and the four sister systems are read-only here. What this app needs there (the `fruit` entry for the Android generator, the sound file, the box-waker allow-list) is written in this repo and listed in status.md for the founder. | The founder said to attach them read-only. |
| 2026-12-22 | D12. The company already prepared a `fruit` schema on `naim-local` (its migration `007_fruit.sql`, not exposed to the Data API). Our migrations create what is missing and tighten what is there, so they run on an empty database and on that one. | Avoids a destructive rebuild of a shared database. |
| 2026-12-22 | D13. The live site never holds demo data. The demo seed is a separate build flag (`VITE_DEMO=1`), off by default and off in `netlify.toml`; without Supabase keys the live site opens an empty book through onboarding, kept on that phone. | Section 14 and the founder: "Never any demo data on this site." |
| 2026-12-22 | D14. Every write is a pure function `(records, person, input) → new records` in `packages/shared/src/engine.ts`; the screens, the offline assistant, the order page, the server functions and Hermes's tools all call it. | One rule in one place: a sale by voice and a sale by tap cannot differ. |
| 2026-12-22 | D15. Stock moves carry no cost; a move's cost follows its batch. Sellers cannot read batches' costs, purchases, supplier debts or expenses from the server at all. | Correcting a crate's price or count corrects every report, and costs cannot leak through a move. |
| 2026-12-22 | D16. Cups and juice are products with their own batches; making them draws the recipe from the fruit, and selling more than were made makes the rest first. | The margin of a cup is its fruit, and a busy seller is never blocked. |
| 2026-12-22 | D17. Profit = sales − cost of fruit sold − lost fruit (spoiled, missing, given, eaten) − expenses. A markdown counts what it brought in as saved. | The owner reads one number that is true. |
| 2026-12-22 | D18. What the assistant can parse is done on the phone at once, online or not; only what it does not understand goes to the business's own Hermes. | A sale by voice takes no network and no model cost; Hermes answers the open questions. |
| 2026-12-22 | D19. fruit-mcp is TypeScript over the same shared tools, not Python. | The master prompt's tools already exist and are tested in `tools.ts`; a second implementation would drift. |
| 2026-12-22 | D20. Charts are drawn with plain elements, not Recharts. | One measure per chart, 100 KB less to load on a cheap phone, and the same look in print. |
| 2026-12-22 | D21. The floating Hermes, menu and + buttons leave while a list scrolls down and return on the way up; they are absent where the screen's own buttons sit there (closing the day, printing, the rider's list). | At 360 px they covered amounts and buttons. |
| 2026-12-22 | D22. Licences start as "Tap to set the date", due in 14 days. | The app never claims a certificate was renewed when nobody said so. |
| 2026-12-22 | D23. Photos are small JPEGs kept in the record itself. | No storage bucket to secure; about 20 KB for a face, up to 150 KB for a certificate. Move to Storage if a stall keeps hundreds. |
| 2026-12-22 | D24. The care payment, its notice and the lock come from one file shared by every client app, `apps/web/src/lib/naim-care.js`. Its source is the company repo's `portal/client-app/naim-care.js`: change it there, then copy. It replaces the old day 14 and day 30 states of 12.6. It shows nothing until the founder switches this client on in NAIM COMMAND; it holds no key; staff never see an amount; the lock covers the screen only, and the owner can download the records from it; in doubt the app stays open. | The founder's rule of 22 Dec 2026: a missed payment, a notice the same day, the app locked 3 days later until it is paid. |
