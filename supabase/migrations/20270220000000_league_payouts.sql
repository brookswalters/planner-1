-- League payouts: where you're at in each league (stage), what each place pays, and league money you hold.
-- Owner-only. Needs the Sports SQL (20270131000000_sports.sql) first. Safe to run more than once.
-- The Sleeper sync upserts named columns only, so it never touches stage or holds_money.

alter table fantasy_leagues add column if not exists stage text;
alter table fantasy_leagues add column if not exists holds_money boolean not null default false;
do $$ begin
  alter table fantasy_leagues add constraint fantasy_leagues_stage_check
    check (stage is null or stage in ('regular','semifinal','final','third_place','out','first','second','third'));
exception when duplicate_object then null; end $$;

alter table sports_settings add column if not exists league_cash numeric(10,2);
do $$ begin
  alter table sports_settings add constraint sports_settings_league_cash_check check (league_cash is null or league_cash >= 0);
exception when duplicate_object then null; end $$;

create table if not exists fantasy_payouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  league_id uuid not null references fantasy_leagues on delete cascade,
  place int check (place is null or place between 1 and 64),          -- null: an extra payment
  label text check (label is null or length(label) <= 100),
  amount numeric(10,2) not null check (amount >= 0),
  paid_to text check (paid_to is null or length(paid_to) <= 100),
  is_me boolean not null default false,
  paid_on date,                                                        -- null: not paid yet
  created_at timestamptz default now(),
  constraint fantasy_payouts_extra_label check (place is not null or length(btrim(coalesce(label, ''))) > 0),
  unique (league_id, place)
);
create index if not exists fantasy_payouts_user on fantasy_payouts (user_id);

alter table fantasy_payouts enable row level security;
drop policy if exists "own fantasy_payouts" on fantasy_payouts;
create policy "own fantasy_payouts" on fantasy_payouts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from fantasy_leagues l where l.id = league_id and l.user_id = (select auth.uid())));

notify pgrst, 'reload schema';
