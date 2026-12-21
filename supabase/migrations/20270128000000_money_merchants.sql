-- What you've told the app about a merchant, by its cleaned-up name (e.g. "kroger"):
-- category: a rule, so every past and future transaction from it goes in that category;
-- not_sub: it repeats but isn't a subscription, so the subscription finder stops offering it.
-- Owner-only. Safe to run more than once.
create table if not exists money_merchants (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  key text not null check (char_length(key) between 2 and 100),
  category text check (category is null or char_length(category) between 1 and 60),
  not_sub boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table money_merchants enable row level security;
drop policy if exists "own money_merchants" on money_merchants;
create policy "own money_merchants" on money_merchants for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
