-- Moving plan: a move date and everything around it (a checklist that counts back from move day, a
-- change-of-address list, packing by room and a budget). Shared with your person when you're paired in Us
-- (scope = the couple, like Apartment search), otherwise yours alone. Never sent to Claude. Safe to run twice.

-- Builds on Apartment search (its sharing and listings): run 20270214000000_apartments.sql first.
do $$
begin
  if to_regprocedure('public.apt_scope()') is null or to_regclass('public.apt_listings') is null then
    raise exception 'Run the Apartment search SQL (20270214000000_apartments.sql) first, then this file.';
  end if;
end $$;

create table if not exists moves (
  id uuid primary key default gen_random_uuid(),
  scope uuid not null default apt_scope(),
  created_by uuid references auth.users on delete set null default auth.uid(),
  name text not null default 'Our move' check (length(btrim(name)) between 1 and 120),
  move_on date not null,
  listing_id uuid references apt_listings on delete set null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists moves_scope_idx on moves (scope, done);

create table if not exists move_items (
  id uuid primary key default gen_random_uuid(),
  move_id uuid not null references moves on delete cascade,
  scope uuid not null default apt_scope(),
  kind text not null check (kind in ('step','address','pack','cost')),
  title text not null check (length(btrim(title)) between 1 and 200),
  -- steps: due this many days before move day (negative = after). Moving the date moves them all.
  days_before int check (days_before is null or days_before between -365 and 365),
  who uuid references auth.users on delete set null,      -- null = either of you
  amount numeric(10,2) check (amount is null or amount between 0 and 1000000),   -- costs
  note text check (note is null or length(note) <= 1000),
  done boolean not null default false,
  done_by uuid references auth.users on delete set null,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists move_items_move_idx on move_items (move_id, kind);

alter table moves enable row level security;
alter table move_items enable row level security;
drop policy if exists "moves scope" on moves;
drop policy if exists "move_items scope" on move_items;
create policy "moves scope" on moves for all to authenticated
  using (scope = (select apt_scope())) with check (scope = (select apt_scope()));
create policy "move_items scope" on move_items for all to authenticated
  using (scope = (select apt_scope()))
  with check (scope = (select apt_scope()) and exists (select 1 from moves m where m.id = move_id and m.scope = (select apt_scope())));

-- Pairing later brings a move you started alone along, like Apartment search.
create or replace function apt_join_pair() returns void
language sql security definer set search_path = public as $$
  update apt_listings set scope = my_pair() where scope = auth.uid() and my_pair() is not null;
  update apt_takes set scope = my_pair() where scope = auth.uid() and my_pair() is not null;
  insert into apt_settings (scope, max_rent, min_beds, move_by, need_pets, need_laundry, need_parking, max_commute)
    select my_pair(), max_rent, min_beds, move_by, need_pets, need_laundry, need_parking, max_commute
    from apt_settings where scope = auth.uid() and my_pair() is not null
    on conflict (scope) do nothing;
  delete from apt_settings where scope = auth.uid() and my_pair() is not null;
  update moves set scope = my_pair() where scope = auth.uid() and my_pair() is not null;
  update move_items set scope = my_pair() where scope = auth.uid() and my_pair() is not null;
$$;
revoke all on function apt_join_pair() from public;
grant execute on function apt_join_pair() to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'move_items') then
    alter publication supabase_realtime add table move_items;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'moves') then
    alter publication supabase_realtime add table moves;
  end if;
end $$;

notify pgrst, 'reload schema';
