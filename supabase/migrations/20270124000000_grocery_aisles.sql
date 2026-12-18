-- Where you put things on the grocery list: move "dry erase board" to Misc once and it goes there next time.
-- Owner-only. Safe to run more than once.
create table if not exists grocery_aisles (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name_key text not null check (char_length(name_key) between 1 and 200),
  aisle text not null check (char_length(aisle) between 1 and 60),
  updated_at timestamptz not null default now(),
  primary key (user_id, name_key)
);
alter table grocery_aisles enable row level security;
drop policy if exists "own grocery_aisles" on grocery_aisles;
create policy "own grocery_aisles" on grocery_aisles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
