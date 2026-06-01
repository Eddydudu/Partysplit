-- Party Split schema
-- Run this in the Supabase SQL editor (or `supabase db reset` with the CLI).
--
-- Three tables: sessions -> participants -> expenses.
-- No auth: the app uses the anon key, so RLS is enabled with permissive
-- policies. Anyone with a session link can read/write that data.

-- gen_random_uuid() lives in pgcrypto (preinstalled on Supabase).
create extension if not exists pgcrypto;

-- A party. Settlement math is normalized to base_currency.
create table if not exists public.sessions (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 80),
  base_currency text not null default 'USD' check (char_length(base_currency) = 3),
  created_at    timestamptz not null default now()
);

-- People in a session. No account, just a display name.
create table if not exists public.participants (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.sessions (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  created_at  timestamptz not null default now()
);

create index if not exists participants_session_id_idx
  on public.participants (session_id);

-- A single payment. participant_ids lists everyone the cost is split across.
-- Multi-currency: amount is in `currency`; exchange_rate converts it to the
-- session's base_currency so settlement runs in one currency.
create table if not exists public.expenses (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid not null references public.sessions (id) on delete cascade,
  payer_id         uuid not null references public.participants (id) on delete cascade,
  description      text,
  amount           numeric(12, 2) not null check (amount > 0),
  currency         text not null default 'USD' check (char_length(currency) = 3),
  exchange_rate    numeric(16, 6) not null default 1 check (exchange_rate > 0),
  participant_ids  uuid[] not null check (array_length(participant_ids, 1) >= 1),
  created_at       timestamptz not null default now()
);

create index if not exists expenses_session_id_idx
  on public.expenses (session_id);

create index if not exists expenses_payer_id_idx
  on public.expenses (payer_id);

-- Row Level Security ---------------------------------------------------------
-- Enabled so nothing is exposed by default, then opened up to the anon role
-- because this is a no-login party tool. Tighten these if you add accounts.

alter table public.sessions     enable row level security;
alter table public.participants enable row level security;
alter table public.expenses     enable row level security;

create policy "public sessions access" on public.sessions
  for all to anon, authenticated using (true) with check (true);

create policy "public participants access" on public.participants
  for all to anon, authenticated using (true) with check (true);

create policy "public expenses access" on public.expenses
  for all to anon, authenticated using (true) with check (true);
