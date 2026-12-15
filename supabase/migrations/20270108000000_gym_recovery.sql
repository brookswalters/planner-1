-- Gym: sauna, steam room, cold plunge and hot tub sessions, and workouts read off a gym app's
-- screenshot (Sports Core or any other). Safe to run more than once. Needs the Gym update first.

alter table gym_workouts drop constraint if exists gym_workouts_kind_check;
alter table gym_workouts add constraint gym_workouts_kind_check
  check (kind in ('lift','run','walk','bike','swim','class','sport','other','sauna','steam','cold','hottub'));

-- Screenshot imports dedupe on ext_id like Apple Fitness does (also added by the Apple update).
alter table gym_workouts add column if not exists source text not null default 'manual';
alter table gym_workouts add column if not exists ext_id text;
create unique index if not exists gym_workouts_ext_idx on gym_workouts (user_id, ext_id) where ext_id is not null;
alter table gym_workouts add column if not exists place text check (place is null or length(place) <= 80);
