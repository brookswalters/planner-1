-- Gym ← Apple Fitness. Workouts from the iPhone (Apple Watch, Fitness, Health) arrive through
-- /api/gym/apple with a token of their own. Safe to run more than once. Needs the Gym update first.

alter table gym_workouts add column if not exists source text not null default 'manual';
alter table gym_workouts add column if not exists ext_id text;          -- Apple's workout id, or kind + start time
alter table gym_workouts add column if not exists start_at timestamptz;
alter table gym_workouts add column if not exists calories int check (calories is null or calories between 0 and 20000);
alter table gym_workouts add column if not exists avg_hr int check (avg_hr is null or avg_hr between 20 and 260);
create unique index if not exists gym_workouts_ext_idx on gym_workouts (user_id, ext_id) where ext_id is not null;

alter table gym_settings add column if not exists apple_last_at timestamptz;  -- last time a workout came in

-- Tokens say what they're for, so the Apple Fitness token can't add tasks and the Siri one can't log workouts.
alter table api_tokens add column if not exists scope text not null default 'capture';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'api_tokens_scope_check') then
    alter table api_tokens add constraint api_tokens_scope_check check (scope in ('capture','fitness'));
  end if;
end $$;
