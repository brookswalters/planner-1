-- Trips on your calendar: each trip day shows as an all-day "✈️ <where>", and optional travel times
-- (leaving on the first day, heading home on the last) block out the timeline so the brain dump plans
-- around them. Kept in step by a trigger. Owner-only. Safe to run more than once.

alter table trips add column if not exists leave_time time;
alter table trips add column if not exists leave_min smallint check (leave_min is null or leave_min between 15 and 1440);
alter table trips add column if not exists back_time time;
alter table trips add column if not exists back_min smallint check (back_min is null or back_min between 15 and 1440);

alter table events_cache add column if not exists trip_id uuid references trips on delete cascade;
create index if not exists events_cache_trip_idx on events_cache (trip_id);

create or replace function trip_events_sync() returns trigger
language plpgsql security invoker set search_path = public as $$
declare e date; tz text := 'America/Chicago';
begin
  delete from events_cache where trip_id = new.id;
  if new.start_on is null then return new; end if;
  e := coalesce(new.end_on, new.start_on);
  if e - new.start_on > 60 then e := new.start_on + 60; end if;   -- keep it sane
  insert into events_cache (id, user_id, calendar, title, start_at, end_at, all_day, fetched_at, trip_id)
  select 'trip|' || new.id || '|' || d::date, new.user_id, 'personal', '✈️ ' || new.destination,
         d::date::timestamp at time zone tz, (d::date + 1)::timestamp at time zone tz, true, now(), new.id
  from generate_series(new.start_on, e, interval '1 day') d;
  if new.leave_time is not null then
    insert into events_cache (id, user_id, calendar, title, start_at, end_at, all_day, fetched_at, trip_id)
    values ('trip|' || new.id || '|leave', new.user_id, 'personal', '✈️ Travel to ' || new.destination,
            (new.start_on + new.leave_time) at time zone tz,
            (new.start_on + new.leave_time) at time zone tz + make_interval(mins => coalesce(new.leave_min, 120)), false, now(), new.id);
  end if;
  if new.back_time is not null then
    insert into events_cache (id, user_id, calendar, title, start_at, end_at, all_day, fetched_at, trip_id)
    values ('trip|' || new.id || '|back', new.user_id, 'personal', '✈️ Travel home from ' || new.destination,
            (e + new.back_time) at time zone tz,
            (e + new.back_time) at time zone tz + make_interval(mins => coalesce(new.back_min, 120)), false, now(), new.id);
  end if;
  return new;
end $$;

drop trigger if exists trips_events on trips;
create trigger trips_events after insert or update of destination, start_on, end_on, leave_time, leave_min, back_time, back_min on trips
  for each row execute function trip_events_sync();

-- Trips that haven't ended yet go on the calendar now.
update trips set destination = destination where coalesce(end_on, start_on) >= current_date - 1;
