-- Repeating meetings: skip one day (holiday, cancelled) or change the time on one day. Safe to run more than once.

alter table event_series add column if not exists skips date[] not null default '{}';
-- { "YYYY-MM-DD": { "start": "HH:MM", "end": "HH:MM" } } for days moved to another time
alter table event_series add column if not exists moves jsonb not null default '{}'::jsonb;

create or replace function event_series_on(s event_series, d date)
returns boolean language sql immutable set search_path = public as $$
  select d >= s.first_day and (s.until is null or d <= s.until) and not (d = any(coalesce(s.skips, '{}'))) and case s.freq
    when 'weekdays' then extract(isodow from d) between 1 and 5
    when 'weekly' then extract(isodow from d) = extract(isodow from s.first_day)
    when 'biweekly' then extract(isodow from d) = extract(isodow from s.first_day) and ((d - s.first_day) / 7) % 2 = 0
    when 'monthly' then extract(isodow from d) = extract(isodow from s.first_day) and (
      case when (extract(day from s.first_day)::int - 1) / 7 = 4
        then extract(month from d + 7) <> extract(month from d)
        else (extract(day from d)::int - 1) / 7 = (extract(day from s.first_day)::int - 1) / 7 end)
    else false end
$$;

-- Same as before, with a day's moved time used when there is one.
create or replace function event_series_fill(p_today date default (now() at time zone 'America/Chicago')::date)
returns int language plpgsql security invoker set search_path = public as $$
declare s event_series; n int := 0; c int;
begin
  for s in select * from event_series loop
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
    from generate_series(greatest(s.first_day, p_today - 14), p_today + 56, interval '1 day') d
    where event_series_on(s, d::date)
    on conflict (id) do update set title = excluded.title, start_at = excluded.start_at, end_at = excluded.end_at,
      all_day = excluded.all_day, calendar = excluded.calendar, fetched_at = excluded.fetched_at
    where (events_cache.title, events_cache.start_at, events_cache.end_at, events_cache.all_day, events_cache.calendar)
      is distinct from (excluded.title, excluded.start_at, excluded.end_at, excluded.all_day, excluded.calendar);
    get diagnostics c = row_count;
    n := n + c;
  end loop;
  return n;
end $$;
