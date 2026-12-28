-- Picks: what's in each app (balance updates over time). Owner-only, Picks page only, never sent to Claude.
-- Needs the Sports SQL (20270131000000_sports.sql) first. Safe to run twice.

create table if not exists sports_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  book text not null check (length(btrim(book)) between 1 and 40),
  balance numeric(12,2) not null check (balance >= 0),
  as_of date not null default current_date,
  created_at timestamptz default now()
);
create index if not exists sports_balances_user on sports_balances (user_id, as_of desc);
alter table sports_balances enable row level security;
drop policy if exists "own sports_balances" on sports_balances;
create policy "own sports_balances" on sports_balances for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
