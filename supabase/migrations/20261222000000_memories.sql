-- Phase 3: Memories (life log), with photos in a private Storage bucket. Safe to run more than once.

create table if not exists memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  happened_on date not null,
  kind text not null default 'other',
  title text not null,
  place text,
  people text[] not null default '{}',
  notes text,
  rating smallint check (rating is null or rating between 1 and 5),
  details jsonb not null default '{}',   -- game: sport, home_team, away_team, home_score, away_score, my_team, result, seat
                                         -- golf_round: score, link
  photo_paths text[] not null default '{}',
  created_at timestamptz default now()
);
alter table memories drop constraint if exists memories_kind_check;
alter table memories add constraint memories_kind_check
  check (kind in ('game','concert','golf_round','trip','milestone','other'));
create index if not exists memories_user_day_idx on memories (user_id, happened_on desc);
-- For "On this day": month and day as text, e.g. '12-14'.
alter table memories add column if not exists month_day text generated always as (lpad(extract(month from happened_on)::int::text, 2, '0') || '-' || lpad(extract(day from happened_on)::int::text, 2, '0')) stored;
create index if not exists memories_user_month_day_idx on memories (user_id, month_day);

alter table memories enable row level security;
drop policy if exists "own memories" on memories;
create policy "own memories" on memories for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Photos: private bucket, each person only touches files under their own folder (<user id>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memories', 'memories', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "own memory photos read" on storage.objects;
drop policy if exists "own memory photos add" on storage.objects;
drop policy if exists "own memory photos change" on storage.objects;
drop policy if exists "own memory photos remove" on storage.objects;
create policy "own memory photos read" on storage.objects for select to authenticated
  using (bucket_id = 'memories' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own memory photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'memories' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own memory photos change" on storage.objects for update to authenticated
  using (bucket_id = 'memories' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own memory photos remove" on storage.objects for delete to authenticated
  using (bucket_id = 'memories' and (storage.foldername(name))[1] = (select auth.uid())::text);
