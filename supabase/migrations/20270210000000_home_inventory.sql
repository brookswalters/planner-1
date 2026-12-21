-- Home inventory: what you own, room by room, with a photo, value and serial number, for insurance.
-- Owner-only; photos go in the private documents bucket under your own folder. Never sent to Claude.
create table if not exists home_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  room text not null default 'Other' check (length(btrim(room)) between 1 and 60),
  category text not null default 'other' check (category in ('electronics','furniture','appliances','jewelry','clothing','tools','sports','art','kitchen','other')),
  value numeric(10,2) check (value is null or (value >= 0 and value < 10000000)),
  quantity smallint not null default 1 check (quantity between 1 and 999),
  bought_on date,
  brand text check (brand is null or length(brand) <= 80),
  serial text check (serial is null or length(serial) <= 120),
  notes text check (notes is null or length(notes) <= 2000),
  photo_path text,
  document_id uuid references documents on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists home_items_user_room_idx on home_items (user_id, room);

alter table home_items enable row level security;
drop policy if exists "own home_items" on home_items;
create policy "own home_items" on home_items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';
