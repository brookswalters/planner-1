-- Sports picks: what paid for each one (your cash or a bonus / free bet), a live-bet tag,
-- and how much of your winnings you've banked (moved out of the apps). Safe to run twice.

alter table sports_picks add column if not exists funding text not null default 'cash';
alter table sports_picks add column if not exists live boolean not null default false;
do $$ begin
  alter table sports_picks add constraint sports_picks_funding_check check (funding in ('cash','bonus'));
exception when duplicate_object then null; end $$;

alter table sports_settings add column if not exists banked numeric(12,2) not null default 0;
do $$ begin
  alter table sports_settings add constraint sports_settings_banked_check check (banked >= 0 and banked <= 10000000);
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
