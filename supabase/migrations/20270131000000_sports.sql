-- Sports: fantasy leagues (Sleeper sync; ESPN/Yahoo by screenshot or by hand), contests & pools, picks,
-- and season totals. Owner-only. Safe to run more than once.

create table if not exists sports_settings (
  user_id uuid primary key references auth.users on delete cascade default auth.uid(),
  sleeper_username text check (sleeper_username is null or length(sleeper_username) between 1 and 60),
  sleeper_user_id text,
  synced_at timestamptz,
  pick_limit numeric(10,2) check (pick_limit is null or pick_limit >= 0),   -- a monthly amount for picks
  updated_at timestamptz default now()
);

create table if not exists fantasy_leagues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  platform text not null default 'other' check (platform in ('sleeper','espn','yahoo','other')),
  ext_id text,                                   -- Sleeper league id
  name text not null check (length(btrim(name)) between 1 and 100),
  season int not null check (season between 2000 and 2100),
  team_name text check (team_name is null or length(team_name) <= 100),
  teams int check (teams is null or teams between 2 and 64),
  wins int not null default 0,
  losses int not null default 0,
  ties int not null default 0,
  points_for numeric(9,2),
  points_against numeric(9,2),
  rank int check (rank is null or rank between 1 and 64),
  status text check (status is null or length(status) <= 30),
  draft_at timestamptz,
  week int check (week is null or week between 0 and 25),
  entry_fee numeric(10,2) check (entry_fee is null or entry_fee >= 0),
  winnings numeric(10,2) check (winnings is null or winnings >= 0),
  note text check (note is null or length(note) <= 500),
  archived boolean not null default false,
  updated_at timestamptz default now(),
  created_at timestamptz default now()
);
create unique index if not exists fantasy_leagues_ext on fantasy_leagues (user_id, platform, ext_id);

create table if not exists fantasy_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  league_id uuid not null references fantasy_leagues on delete cascade,
  week int not null check (week between 0 and 25),
  my_score numeric(7,2),
  opp_name text check (opp_name is null or length(opp_name) <= 100),
  opp_score numeric(7,2),
  unique (league_id, week)
);

create table if not exists sports_picks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  placed_on date not null default current_date,
  event_at timestamptz,
  sport text check (sport is null or length(sport) <= 30),
  event text not null check (length(btrim(event)) between 1 and 200),
  pick text not null check (length(btrim(pick)) between 1 and 200),
  kind text not null default 'straight' check (kind in ('straight','parlay','prop','future','other')),
  odds int check (odds is null or odds <= -100 or odds >= 100),     -- American odds
  stake numeric(10,2) not null check (stake > 0),
  result text not null default 'pending' check (result in ('pending','won','lost','push','cashout')),
  payout numeric(12,2) check (payout is null or payout >= 0),       -- total returned (stake included)
  book text check (book is null or length(book) <= 40),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz default now()
);
create index if not exists sports_picks_user_placed on sports_picks (user_id, placed_on desc);

create table if not exists sports_contests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  kind text not null default 'pickem' check (kind in ('pickem','bracket','survivor','dfs','other')),
  sport text check (sport is null or length(sport) <= 30),
  entry_fee numeric(10,2) check (entry_fee is null or entry_fee >= 0),
  deadline timestamptz,
  status text not null default 'open' check (status in ('open','active','done')),
  standing text check (standing is null or length(standing) <= 60),
  winnings numeric(10,2) check (winnings is null or winnings >= 0),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz default now()
);

do $$
declare t text;
begin
  foreach t in array array['sports_settings','fantasy_leagues','fantasy_weeks','sports_picks','sports_contests'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own %s" on %I', t, t);
    execute format('create policy "own %s" on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t, t);
  end loop;
end $$;

notify pgrst, 'reload schema';
