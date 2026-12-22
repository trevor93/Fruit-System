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
