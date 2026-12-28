-- Picks: a rollover tracker (bonus wagering left to finish) and a bankroll with a unit size.
-- Owner-only, Sports page only, never sent to Claude. Needs the Sports SQL (20270131000000_sports.sql) first. Safe to run twice.

create table if not exists sports_rollovers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  book text not null check (length(btrim(book)) between 1 and 40),
  total numeric(12,2) not null check (total > 0),                       -- the full amount to bet
  done_before numeric(12,2) not null default 0 check (done_before >= 0), -- already bet when you last updated it
  counted_from timestamptz not null default now(),                     -- bets logged after this count on top
  ends_on date not null,
  min_odds int check (min_odds is null or min_odds <= -100 or min_odds >= 100),  -- American; null = any odds count
  parlays_count boolean not null default true,
  bonus_amount numeric(12,2) check (bonus_amount is null or bonus_amount >= 0), -- bonus funds in the balance (lost if you stop)
  locked_cash numeric(12,2) check (locked_cash is null or locked_cash >= 0),    -- your own money in it (you can take it out if you stop)
  status text not null default 'active' check (status in ('active','done','dropped')),
  note text check (note is null or length(note) <= 300),
  created_at timestamptz default now()
);
alter table sports_rollovers add column if not exists locked_cash numeric(12,2);
do $$ begin
  alter table sports_rollovers add constraint sports_rollovers_locked_cash_check check (locked_cash is null or locked_cash >= 0);
exception when duplicate_object then null; end $$;
create index if not exists sports_rollovers_user on sports_rollovers (user_id, status);
alter table sports_rollovers enable row level security;
drop policy if exists "own sports_rollovers" on sports_rollovers;
create policy "own sports_rollovers" on sports_rollovers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter table sports_settings add column if not exists bankroll numeric(12,2);
alter table sports_settings add column if not exists bankroll_since timestamptz;
alter table sports_settings add column if not exists unit_pct numeric(4,2) not null default 1;
do $$ begin
  alter table sports_settings add constraint sports_settings_bankroll_check check (bankroll is null or bankroll >= 0);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table sports_settings add constraint sports_settings_unit_pct_check check (unit_pct between 0.25 and 10);
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
