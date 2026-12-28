-- Picks: sportsbooks you track (link, hidden), bonus funds inside a balance, and deposits/withdrawals.
-- Owner-only, Picks page only, never sent to Claude. Needs 20270222000000_book_balances.sql first. Safe to run twice.

create table if not exists sports_books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 40),
  url text check (url is null or (url ~* '^https://' and length(url) <= 300)),
  hidden boolean not null default false,
  created_at timestamptz default now()
);
create unique index if not exists sports_books_name on sports_books (user_id, lower(btrim(name)));
alter table sports_books enable row level security;
drop policy if exists "own sports_books" on sports_books;
create policy "own sports_books" on sports_books for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- How much of a balance is bonus funds (the rest is your cash).
alter table sports_balances add column if not exists bonus numeric(12,2);
do $$ begin
  alter table sports_balances add constraint sports_balances_bonus_check check (bonus is null or (bonus >= 0 and bonus <= balance));
exception when duplicate_object then null; end $$;

create table if not exists sports_moves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  book text not null check (length(btrim(book)) between 1 and 40),
  kind text not null check (kind in ('deposit','withdraw')),
  amount numeric(12,2) not null check (amount > 0),
  on_date date not null default current_date,
  note text check (note is null or length(note) <= 200),
  created_at timestamptz default now()
);
create index if not exists sports_moves_user on sports_moves (user_id, on_date desc);
alter table sports_moves enable row level security;
drop policy if exists "own sports_moves" on sports_moves;
create policy "own sports_moves" on sports_moves for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
