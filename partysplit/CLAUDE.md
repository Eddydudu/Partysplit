@AGENTS.md

# Party Split

Gamified bill-splitting web app for Gen Z party scenes. You log who paid for
what at a party, and the app figures out who owes who — then crowns a **hero**
(spent the most) and roasts a **loser** (owes the most) on a shareable results
page.

## Stack

- **Next.js 16.2.7** (App Router, React 19) — see `AGENTS.md`: read
  `node_modules/next/dist/docs/` before writing Next.js code, the APIs differ
  from older versions.
- **Supabase** (Postgres + auto-generated REST API) — data layer, no auth.
- **Tailwind CSS v4** — styling.
- **TypeScript** — strict mode on.

## Core features

1. **Create a session** — a party gets a name (e.g. "Sarah's Bday").
2. **Add participants** — no signup, just a display name per person.
3. **Log expenses** — who paid, amount, currency, and which participants the
   cost is split between.
4. **Settle up** — compute the minimal set of "X owes Y" transfers.
5. **Gamified results** — assign hero / loser titles based on the numbers.

## Architecture

```
app/
  template.tsx              Re-mounts per navigation → replays page transition
  page.tsx                  Landing + create-session flow (client)
  components/Wordmark.tsx    Shared logotype
  components/BackButton.tsx  History-aware back nav (router.back + fallback)
  s/[id]/page.tsx           Party room route (server, unwraps params)
  s/[id]/PartyRoom.tsx      Room UI: participants, expenses, realtime (client)
  s/[id]/ExpenseForm.tsx    Add/edit expense form + live-FX + exclusion (client)
  s/[id]/results/page.tsx   Results route (server)
  s/[id]/results/Results.tsx  Gamified settlement page, realtime (client)
  globals.css               Neon-rave theme tokens, animations, utilities
lib/
  supabase.ts               Supabase browser client + DB row types
  currency.ts               Currency list + live exchange-rate lookup
  settlement.ts             PURE balances / transfers / titles logic
  settlement.test.ts        Vitest unit tests for settlement
supabase/
  schema.sql                Full schema (run in the Supabase SQL editor)
  migrations/               Incremental SQL applied after the base schema
```

Routes: `/` (create) → `/s/[id]` (party room) → `/s/[id]/results` (settle up).
Dynamic-route `page.tsx` files are Server Components that `await params` and
hand the `id` to a sibling Client Component; the Client Components read/write
Supabase directly with the anon key.

### Realtime

The room and results pages subscribe to Supabase `postgres_changes` on
`participants` and `expenses` (filtered by session) so every device stays in
sync live. Local edits are optimistic and merged idempotently by `id`, so the
realtime echo never duplicates. Requires the tables to be in the
`supabase_realtime` publication (see `migrations/0002`).

### Removing a participant

`supabase.rpc('remove_participant', { p_id })` runs a `SECURITY DEFINER`
function (migration `0002`) that drops the person from every expense's
`participant_ids`, deletes any expense left with an empty split, and deletes
the participant (cascading the expenses they paid for) — all atomically.

### Data model (3 tables)

- **sessions** — one row per party. Holds the name and a `base_currency` that
  settlement math is normalized to.
- **participants** — people in a session. Identified by name only, no account.
- **expenses** — one row per payment. References the `payer` and lists the
  `participant_ids` the cost is split across. Multi-currency is handled by
  storing the original `currency` plus an `exchange_rate` to the session's
  base currency, so settlement always works in one currency.

`participant_ids` is a `uuid[]` column rather than a join table to keep the
schema to the three tables above; the array lists everyone sharing an expense.

### Auth model

There is **no auth**. The app uses Supabase's anon key from the browser, and
the schema uses permissive RLS policies (see `supabase/schema.sql`). Anyone
with a session link can read and write that session's data — appropriate for a
throwaway party-night tool, not for sensitive data.

### Settlement logic

Each expense is converted to the session's base currency
(`amount * exchange_rate`), split evenly among `participant_ids`. For each
participant: `net = total_paid - total_share`. Positive net = owed money
(hero-leaning), negative net = owes money (loser-leaning). Transfers are
derived by greedily matching the biggest creditor to the biggest debtor.

Live FX: `currency.ts` resolves the rate (`open.er-api.com`, free, no key) at
log time and stores it on the expense, so settlement is single-currency and
stable. If the lookup fails, the expense form falls back to manual rate entry.

Gamification (`assignTitles`): 👑 Hero (highest net), 💀 Loser (lowest net),
💸 Big Spender (most paid), 😇 Most Generous (most rounds fronted), 🥷
Freeloader (owes but never paid), 👻 Ghost (in zero expenses). Titles only
appear when a deserving recipient exists.

## Environment

Copy `.env.local.example` to `.env.local` and fill in:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Both are `NEXT_PUBLIC_`-prefixed because the client talks to Supabase directly.

## Commands

- `npm run dev` — start the dev server
- `npm run build` — production build
- `npm run lint` — ESLint (run as `eslint`; note `next lint` is removed in 16)
- `npm run test` — Vitest (settlement unit tests)
