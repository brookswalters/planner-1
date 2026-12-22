-- Apartment search: listings you're looking at, each person's rating and pros & cons, and what you need.
-- Shared with your person when you're paired in Us (scope = the couple), otherwise yours alone (scope = you).
-- Nothing here is sent to Claude except listing text you paste to fill the form. Safe to run more than once.

create or replace function apt_scope() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(my_pair(), auth.uid())
$$;

create table if not exists apt_listings (
  id uuid primary key default gen_random_uuid(),
  scope uuid not null default apt_scope(),
  added_by uuid references auth.users on delete set null default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 200),       -- building or address
  url text check (url is null or (url ~* '^https?://' and length(url) <= 2000)),
  rent numeric(8,2) check (rent is null or rent between 0 and 100000),
  fees_month numeric(8,2) check (fees_month is null or fees_month between 0 and 100000),   -- parking, utilities, trash, amenity
  deposit numeric(8,2) check (deposit is null or deposit between 0 and 100000),
  beds numeric(3,1) check (beds is null or beds between 0 and 20),
  baths numeric(3,1) check (baths is null or baths between 0 and 20),
  sqft int check (sqft is null or sqft between 0 and 20000),
  available_on date,
  lease_months smallint check (lease_months is null or lease_months between 1 and 36),
  pets text check (pets is null or pets in ('yes','cats','dogs','no')),
  pet_rent numeric(7,2) check (pet_rent is null or pet_rent between 0 and 10000),
  pet_fee numeric(8,2) check (pet_fee is null or pet_fee between 0 and 100000),
  laundry text check (laundry is null or laundry in ('unit','building','none')),
  parking text check (parking is null or parking in ('garage','lot','street','none')),
  commute_min smallint check (commute_min is null or commute_min between 0 and 600),
  status text not null default 'saved' check (status in ('saved','tour','toured','applied','approved','signed','passed','gone')),
  tour_at timestamptz,
  notes text check (notes is null or length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists apt_listings_scope_idx on apt_listings (scope, status);

-- Each person's take on a listing: one rating, any number of pros and cons.
create table if not exists apt_takes (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references apt_listings on delete cascade,
  scope uuid not null default apt_scope(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  kind text not null check (kind in ('pro','con','rating')),
  text text check (text is null or length(btrim(text)) between 1 and 300),
  rating smallint check (rating is null or rating between 1 and 5),
  created_at timestamptz not null default now(),
  check ((kind = 'rating') = (rating is not null)),
  check ((kind = 'rating') = (text is null))
);
create unique index if not exists apt_takes_one_rating on apt_takes (listing_id, user_id) where kind = 'rating';
create index if not exists apt_takes_listing_idx on apt_takes (listing_id);

-- What you're looking for: budget, move-by date, beds, and must-haves.
create table if not exists apt_settings (
  scope uuid primary key default apt_scope(),
  max_rent numeric(8,2) check (max_rent is null or max_rent between 0 and 100000),
  min_beds numeric(3,1) check (min_beds is null or min_beds between 0 and 20),
  move_by date,
  need_pets boolean not null default false,
  need_laundry boolean not null default false,
  need_parking boolean not null default false,
  max_commute smallint check (max_commute is null or max_commute between 0 and 600),
  updated_at timestamptz not null default now()
);

alter table apt_listings enable row level security;
alter table apt_takes enable row level security;
alter table apt_settings enable row level security;
drop policy if exists "apt_listings scope" on apt_listings;
drop policy if exists "apt_takes scope" on apt_takes;
drop policy if exists "apt_takes own" on apt_takes;
drop policy if exists "apt_settings scope" on apt_settings;
create policy "apt_listings scope" on apt_listings for all to authenticated
  using (scope = (select apt_scope())) with check (scope = (select apt_scope()));
-- Both of you see every take; you only add, change or remove your own.
create policy "apt_takes scope" on apt_takes for select to authenticated using (scope = (select apt_scope()));
create policy "apt_takes own" on apt_takes for all to authenticated
  using (scope = (select apt_scope()) and user_id = (select auth.uid()))
  with check (scope = (select apt_scope()) and user_id = (select auth.uid())
    and exists (select 1 from apt_listings l where l.id = listing_id and l.scope = (select apt_scope())));
create policy "apt_settings scope" on apt_settings for all to authenticated
  using (scope = (select apt_scope())) with check (scope = (select apt_scope()));

-- Pairing up later: bring what you saved alone into the couple's search (only for the person pairing).
create or replace function apt_join_pair() returns void
language sql security definer set search_path = public as $$
  update apt_listings set scope = my_pair() where scope = auth.uid() and my_pair() is not null;
  update apt_takes set scope = my_pair() where scope = auth.uid() and my_pair() is not null;
  -- What you need comes along too, unless the two of you already set it up together.
  insert into apt_settings (scope, max_rent, min_beds, move_by, need_pets, need_laundry, need_parking, max_commute)
    select my_pair(), max_rent, min_beds, move_by, need_pets, need_laundry, need_parking, max_commute
    from apt_settings where scope = auth.uid() and my_pair() is not null
    on conflict (scope) do nothing;
  delete from apt_settings where scope = auth.uid() and my_pair() is not null;
$$;
revoke all on function apt_join_pair() from public;
grant execute on function apt_join_pair() to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'apt_listings') then
    alter publication supabase_realtime add table apt_listings;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'apt_takes') then
    alter publication supabase_realtime add table apt_takes;
  end if;
end $$;

notify pgrst, 'reload schema';
