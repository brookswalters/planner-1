-- Card games: Golf scores and its online 1v1 match. Shared with your person when you're paired in Us
-- (scope = the couple), otherwise yours alone (scope = you). Swoop and the poker trainer keep their
-- progress on the device and need nothing here. Safe to run more than once.

create table if not exists golf_cards (
  id uuid primary key default gen_random_uuid(),
  scope uuid not null,                                 -- my_pair() when paired, else your user id
  kind text not null check (kind in ('game','config','live')),
  key text not null check (length(key) between 1 and 60),
  data jsonb not null check (pg_column_size(data) <= 200000),
  updated_by uuid references auth.users on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (scope, kind, key)
);

-- Where the signed-in person's Golf lives: the couple if paired, else themselves.
create or replace function golf_scope() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(my_pair(), auth.uid())
$$;

alter table golf_cards alter column scope set default golf_scope();

alter table golf_cards enable row level security;
drop policy if exists "golf own scope" on golf_cards;
create policy "golf own scope" on golf_cards for all to authenticated
  using (scope = (select golf_scope()))
  with check (scope = (select golf_scope()));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'golf_cards') then
    alter publication supabase_realtime add table golf_cards;
  end if;
end $$;
