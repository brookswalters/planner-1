-- Picks: closing odds (did you beat the market's final price?), pick'em entries, and promos with expiry dates.
-- Owner-only, like the rest of Picks. Safe to run more than once.

alter table sports_picks add column if not exists close_odds integer;
do $$ begin
  alter table sports_picks add constraint sports_picks_close_odds_check check (close_odds is null or close_odds <= -100 or close_odds >= 100);
exception when duplicate_object then null; end $$;

-- Pick'em entries (e.g. a 3-pick at 6x) as their own kind.
alter table sports_picks drop constraint if exists sports_picks_kind_check;
alter table sports_picks add constraint sports_picks_kind_check check (kind in ('straight', 'parlay', 'prop', 'future', 'pickem', 'other'));

create table if not exists sports_promos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  book text not null check (length(btrim(book)) between 1 and 40),
  kind text not null default 'bonus_bet' check (kind in ('bonus_bet', 'boost', 'deposit_match', 'other')),
  title text not null check (length(btrim(title)) between 1 and 120),
  amount numeric(10,2) check (amount is null or amount >= 0),
  expires_on date,
  used_on date,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists sports_promos_user on sports_promos (user_id, expires_on);
alter table sports_promos enable row level security;
drop policy if exists "own sports_promos" on sports_promos;
create policy "own sports_promos" on sports_promos for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

notify pgrst, 'reload schema';
