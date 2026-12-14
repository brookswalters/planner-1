-- Siri / Shortcuts quick-add and weather. Safe to run more than once.

-- Personal tokens for the Shortcut. Only a SHA-256 hash is stored; the token itself is shown once.
create table if not exists api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  token_hash text not null unique,
  label text,
  created_at timestamptz default now(),
  last_used_at timestamptz
);
alter table api_tokens enable row level security;
drop policy if exists "own api_tokens read" on api_tokens;
create policy "own api_tokens read" on api_tokens for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own api_tokens delete" on api_tokens;
create policy "own api_tokens delete" on api_tokens for delete to authenticated using (user_id = (select auth.uid()));
-- (Tokens are created by the server, never directly by the browser.)

-- Everything captured from Siri / the Share sheet. Planner people review these on Today;
-- list people get them added to a list right away (processed_at set at once).
create table if not exists captures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  text text not null,
  source text default 'shortcut',
  created_at timestamptz default now(),
  processed_at timestamptz
);
create index if not exists captures_user_open_idx on captures (user_id, created_at) where processed_at is null;
alter table captures enable row level security;
drop policy if exists "own captures" on captures;
create policy "own captures" on captures for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'captures') then
    alter publication supabase_realtime add table captures;
  end if;
end $$;

-- Weather location (rounded; only coordinates are ever sent to the weather service).
alter table profiles add column if not exists weather_lat numeric(6,2);
alter table profiles add column if not exists weather_lon numeric(6,2);
alter table profiles add column if not exists weather_place text;
