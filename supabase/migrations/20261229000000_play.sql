-- Play: daily puzzle games (launcher, pasted results, streaks), video games (board + sessions) and
-- the Minecraft Realm build list. Owner-only. Safe to run more than once.

create table if not exists daily_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 60),
  url text not null check (url ~* '^https?://' and char_length(url) <= 500),
  category text not null default 'other' check (category in ('word', 'sports', 'trivia', 'geo', 'other')),
  share_pattern text,                     -- a built-in parser key ('wordle') or a saved parser (JSON)
  lower_better boolean not null default true,
  mine boolean not null default false,    -- a game I built myself
  active boolean not null default true,
  sort smallint not null default 0,
  created_at timestamptz default now()
);
create index if not exists daily_games_user on daily_games (user_id, sort);

create table if not exists daily_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  game_id uuid not null references daily_games on delete cascade,
  played_on date not null,
  raw_share text check (raw_share is null or char_length(raw_share) <= 4000),
  score numeric,
  solved boolean,
  details jsonb not null default '{}',    -- summary ("3/6"), puzzle number, mistakes, hints, …
  created_at timestamptz default now(),
  unique (game_id, played_on)
);
create index if not exists daily_results_user on daily_results (user_id, played_on desc);

create table if not exists video_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 120),
  platform text,
  status text not null default 'backlog' check (status in ('backlog', 'playing', 'finished', 'dropped')),
  started_on date,
  finished_on date,
  hours numeric not null default 0 check (hours >= 0),   -- hours played before sessions were logged here
  rating smallint check (rating between 1 and 5),
  notes text,
  cover_path text,
  sort int not null default 0,
  created_at timestamptz default now()
);

create table if not exists game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  game_id uuid not null references video_games on delete cascade,
  played_on date not null,
  minutes int not null check (minutes between 1 and 1440),
  with_people text[] not null default '{}',
  note text,
  memory_id uuid references memories on delete set null,
  created_at timestamptz default now()
);
create index if not exists game_sessions_user on game_sessions (user_id, played_on desc);

create table if not exists realm_builds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  status text not null default 'idea' check (status in ('current', 'next', 'idea', 'done')),
  notes text,
  with_people text[] not null default '{}',
  done_on date,
  memory_id uuid references memories on delete set null,
  sort int not null default 0,
  created_at timestamptz default now()
);

do $$
declare t text;
begin
  foreach t in array array['daily_games', 'daily_results', 'video_games', 'game_sessions', 'realm_builds'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

-- A result or session must point at one of your own games.
create or replace function play_own_game() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if tg_table_name = 'daily_results' and not exists (select 1 from daily_games g where g.id = new.game_id and g.user_id = new.user_id) then
    raise exception 'Not your game';
  end if;
  if tg_table_name = 'game_sessions' and not exists (select 1 from video_games g where g.id = new.game_id and g.user_id = new.user_id) then
    raise exception 'Not your game';
  end if;
  return new;
end $$;
drop trigger if exists daily_results_own on daily_results;
create trigger daily_results_own before insert or update on daily_results for each row execute function play_own_game();
drop trigger if exists game_sessions_own on game_sessions;
create trigger game_sessions_own before insert or update on game_sessions for each row execute function play_own_game();
