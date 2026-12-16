-- Daily habits, morning/evening routines, the evening mood & energy check-in, focus sessions,
-- and warranties & documents (with a private file bucket). Everything is owner-only.
-- Safe to run more than once.

-- Habits: small daily things with a check-off (or a count, like 8 glasses of water).
create table if not exists habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  emoji text check (emoji is null or length(emoji) <= 8),
  days int[] not null default '{0,1,2,3,4,5,6}',      -- 0 = Monday … 6 = Sunday
  target smallint not null default 1 check (target between 1 and 50),  -- times a day
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz default now(),
  check (days <@ array[0,1,2,3,4,5,6] and cardinality(days) > 0)
);
create index if not exists habits_user_idx on habits (user_id, sort);

create table if not exists habit_checks (
  habit_id uuid not null references habits on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  count smallint not null default 1 check (count between 0 and 50),
  primary key (habit_id, day)
);
create index if not exists habit_checks_user_day on habit_checks (user_id, day);

-- Routines: a checklist you run at a time of day (morning, bedtime). Steps reset each day.
create table if not exists routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  at time not null default '07:00',
  days int[] not null default '{0,1,2,3,4,5,6}',
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz default now(),
  check (days <@ array[0,1,2,3,4,5,6] and cardinality(days) > 0)
);
create table if not exists routine_steps (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references routines on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  text text not null check (length(btrim(text)) between 1 and 120),
  minutes smallint check (minutes is null or minutes between 1 and 240),
  sort int not null default 0
);
create index if not exists routine_steps_routine_idx on routine_steps (routine_id, sort);
create table if not exists routine_checks (
  step_id uuid not null references routine_steps on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  primary key (step_id, day)
);
create index if not exists routine_checks_user_day on routine_checks (user_id, day);

-- Evening check-in: mood and energy, 1–5. Never sent to Claude.
create table if not exists checkins (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  day date not null,
  mood smallint check (mood is null or mood between 1 and 5),
  energy smallint check (energy is null or energy between 1 and 5),
  note text check (note is null or length(note) <= 500),
  updated_at timestamptz default now(),
  primary key (user_id, day)
);

-- Focus sessions: time spent on a task (or an area), for the weekly hours by area.
create table if not exists focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  task_id uuid references tasks on delete set null,
  area text not null default 'personal',
  label text check (label is null or length(label) <= 200),
  started_at timestamptz not null default now(),
  minutes smallint not null check (minutes between 1 and 600),
  created_at timestamptz default now()
);
create index if not exists focus_sessions_user_idx on focus_sessions (user_id, started_at desc);

-- Warranties & documents: what it is, when it runs out, and an optional photo or PDF.
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  kind text not null default 'warranty' check (kind in ('warranty','receipt','manual','id','insurance','other')),
  title text not null check (length(btrim(title)) between 1 and 120),
  bought_on date,
  expires_on date,
  amount numeric check (amount is null or amount between 0 and 10000000),
  notes text check (notes is null or length(notes) <= 2000),
  file_path text check (file_path is null or length(file_path) <= 300),
  file_type text check (file_type is null or file_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists documents_user_idx on documents (user_id, expires_on);
drop trigger if exists documents_set_updated_at on documents;
create trigger documents_set_updated_at before update on documents
  for each row execute function set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['habits','habit_checks','routines','routine_steps','routine_checks','checkins','focus_sessions','documents'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- A check or a step only counts against your own habit / routine.
create or replace function own_parent_check() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  -- One table per branch: NEW only has the columns of the table that fired.
  if tg_table_name = 'habit_checks' then
    if not exists (select 1 from habits h where h.id = new.habit_id and h.user_id = new.user_id) then raise exception 'not your habit'; end if;
  elsif tg_table_name = 'routine_steps' then
    if not exists (select 1 from routines r where r.id = new.routine_id and r.user_id = new.user_id) then raise exception 'not your routine'; end if;
  elsif tg_table_name = 'routine_checks' then
    if not exists (select 1 from routine_steps st where st.id = new.step_id and st.user_id = new.user_id) then raise exception 'not your step'; end if;
  elsif tg_table_name = 'focus_sessions' then
    if new.task_id is not null and not exists (select 1 from tasks t where t.id = new.task_id and t.user_id = new.user_id) then raise exception 'not your task'; end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['habit_checks','routine_steps','routine_checks','focus_sessions'] loop
    execute format('drop trigger if exists %I on %I', t || '_own_parent', t);
    execute format('create trigger %I before insert or update on %I for each row execute function own_parent_check()', t || '_own_parent', t);
  end loop;
end $$;

-- Checks sync live between your phone and iPad.
do $$
declare t text;
begin
  foreach t in array array['habit_checks','routine_checks','checkins'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- Document files: private bucket, each person only touches files under their own folder (<user id>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 15728640, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

drop policy if exists "own documents read" on storage.objects;
drop policy if exists "own documents add" on storage.objects;
drop policy if exists "own documents change" on storage.objects;
drop policy if exists "own documents remove" on storage.objects;
create policy "own documents read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own documents add" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own documents change" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own documents remove" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
