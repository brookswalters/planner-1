-- Repeating meetings from a calendar screenshot: a series (every weekday, weekly, every 2 weeks, or
-- monthly on the same weekday) that fills events_cache for the next 8 weeks. Owner-only. Safe to run more than once.

create table if not exists event_series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  calendar text not null default 'work' check (calendar in ('work','personal')),
  title text not null check (length(btrim(title)) between 1 and 200),
  start_time time,                         -- null when all_day
  end_time time,
  all_day boolean not null default false,
  freq text not null check (freq in ('weekdays','weekly','biweekly','monthly')),
  first_day date not null,                 -- the first meeting; sets the weekday (and week parity / nth weekday)
  until date,                              -- last day it can happen; null = no end
  created_at timestamptz default now(),
  check (all_day or (start_time is not null and end_time is not null and end_time > start_time)),
  check (until is null or until >= first_day)
);
create index if not exists event_series_user_idx on event_series (user_id);

alter table events_cache add column if not exists series_id uuid references event_series on delete cascade;
create index if not exists events_cache_series_idx on events_cache (series_id);

alter table event_series enable row level security;
drop policy if exists "own event_series" on event_series;
create policy "own event_series" on event_series for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Does series s have a meeting on day d?
create or replace function event_series_on(s event_series, d date)
returns boolean language sql immutable set search_path = public as $$
  select d >= s.first_day and (s.until is null or d <= s.until) and case s.freq
    when 'weekdays' then extract(isodow from d) between 1 and 5
    when 'weekly' then extract(isodow from d) = extract(isodow from s.first_day)
    when 'biweekly' then extract(isodow from d) = extract(isodow from s.first_day) and ((d - s.first_day) / 7) % 2 = 0
    when 'monthly' then extract(isodow from d) = extract(isodow from s.first_day) and (
      case when (extract(day from s.first_day)::int - 1) / 7 = 4
        then extract(month from d + 7) <> extract(month from d)          -- "last <weekday>"
        else (extract(day from d)::int - 1) / 7 = (extract(day from s.first_day)::int - 1) / 7 end)
    else false end
$$;

-- Fill events_cache with each series' meetings from 2 weeks back to 8 weeks ahead, and drop
-- upcoming rows that no longer match (after an edit). SECURITY INVOKER: RLS keeps a signed-in caller
-- to their own series; the cron route calls it with the service role for everyone. Returns rows written.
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
           case when s.all_day then d::date::timestamp else d::date + s.start_time end at time zone 'America/Chicago',
           case when s.all_day then (d::date + 1)::timestamp else d::date + s.end_time end at time zone 'America/Chicago',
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
