-- Your own events (dentist 3pm, dinner Friday 7pm), one-off or repeating, made in the app. They're
-- event series like the repeating meetings from screenshots, with two more repeats (every day,
-- every year) and "once". A series now fills its calendar rows as soon as it's saved.
-- Owner-only. Safe to run more than once.

alter table event_series drop constraint if exists event_series_freq_check;
alter table event_series add constraint event_series_freq_check
  check (freq in ('once','daily','weekdays','weekly','biweekly','monthly','yearly'));
alter table event_series add column if not exists location text check (location is null or length(location) <= 200);
alter table event_series add column if not exists source text not null default 'screenshot' check (source in ('screenshot','app'));

create or replace function event_series_on(s event_series, d date)
returns boolean language sql immutable set search_path = public as $$
  select d >= s.first_day and (s.until is null or d <= s.until) and not (d = any(coalesce(s.skips, '{}'))) and case s.freq
    when 'once' then d = s.first_day
    when 'daily' then true
    when 'weekdays' then extract(isodow from d) between 1 and 5
    when 'weekly' then extract(isodow from d) = extract(isodow from s.first_day)
    when 'biweekly' then extract(isodow from d) = extract(isodow from s.first_day) and ((d - s.first_day) / 7) % 2 = 0
    when 'monthly' then extract(isodow from d) = extract(isodow from s.first_day) and (
      case when (extract(day from s.first_day)::int - 1) / 7 = 4
        then extract(month from d + 7) <> extract(month from d)
        else (extract(day from d)::int - 1) / 7 = (extract(day from s.first_day)::int - 1) / 7 end)
    when 'yearly' then extract(month from d) = extract(month from s.first_day) and (
      extract(day from d) = extract(day from s.first_day)
      -- Feb 29 falls on Feb 28 in other years
      or (extract(month from s.first_day) = 2 and extract(day from s.first_day) = 29 and extract(day from d) = 28
          and extract(day from (date_trunc('year', d) + interval '1 month 28 days')) <> 29))
    else false end
$$;

-- One series: drop upcoming rows that no longer match, write the rest. Weekly-ish ones fill 8 weeks
-- ahead; one-off, monthly and yearly ones about a year, so the month view can show them.
create or replace function event_series_fill_one(s event_series, p_today date)
returns int language plpgsql security invoker set search_path = public as $$
declare c int; horizon int := case when s.freq in ('once','monthly','yearly') then 400 else 56 end;
begin
  delete from events_cache e where e.series_id = s.id
    and e.start_at >= (p_today::timestamp at time zone 'America/Chicago')
    and not event_series_on(s, (e.start_at at time zone 'America/Chicago')::date);
  insert into events_cache (id, user_id, calendar, title, start_at, end_at, all_day, fetched_at, series_id)
  select 'ser|' || s.id || '|' || d::date, s.user_id, s.calendar, s.title,
         case when s.all_day then d::date::timestamp
              else d::date + coalesce((s.moves -> d::date::text ->> 'start')::time, s.start_time) end at time zone 'America/Chicago',
         case when s.all_day then (d::date + 1)::timestamp
              else d::date + coalesce((s.moves -> d::date::text ->> 'end')::time, s.end_time) end at time zone 'America/Chicago',
         s.all_day, now(), s.id
  from generate_series(greatest(s.first_day, p_today - 14), p_today + horizon, interval '1 day') d
  where event_series_on(s, d::date)
  on conflict (id) do update set title = excluded.title, start_at = excluded.start_at, end_at = excluded.end_at,
    all_day = excluded.all_day, calendar = excluded.calendar, fetched_at = excluded.fetched_at
  where (events_cache.title, events_cache.start_at, events_cache.end_at, events_cache.all_day, events_cache.calendar)
    is distinct from (excluded.title, excluded.start_at, excluded.end_at, excluded.all_day, excluded.calendar);
  get diagnostics c = row_count;
  return c;
end $$;

create or replace function event_series_fill(p_today date default (now() at time zone 'America/Chicago')::date)
returns int language plpgsql security invoker set search_path = public as $$
declare s event_series; n int := 0;
begin
  for s in select * from event_series loop
    n := n + event_series_fill_one(s, p_today);
  end loop;
  return n;
end $$;

-- Saving a series puts it on the calendar right away.
create or replace function event_series_changed() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  perform event_series_fill_one(new, (now() at time zone 'America/Chicago')::date);
  return new;
end $$;
drop trigger if exists event_series_changed on event_series;
create trigger event_series_changed after insert or update on event_series
  for each row execute function event_series_changed();
