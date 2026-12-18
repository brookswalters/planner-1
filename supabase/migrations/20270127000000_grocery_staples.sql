-- Staples: things you buy over and over (milk, eggs, paper towels). They go back on the grocery list
-- by themselves once it's been long enough since you last checked them off. Owner-only. Safe to run more than once.
create table if not exists grocery_staples (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name_key text not null check (char_length(name_key) between 1 and 200),
  name text not null check (char_length(name) between 1 and 200),
  every_days int not null default 7 check (every_days in (7, 14, 30)),
  last_bought date,
  created_at timestamptz not null default now(),
  primary key (user_id, name_key)
);
alter table grocery_staples enable row level security;
drop policy if exists "own grocery_staples" on grocery_staples;
create policy "own grocery_staples" on grocery_staples for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
