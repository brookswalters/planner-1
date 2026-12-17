-- Repeating meetings on several weekdays (Mon/Wed/Fri): `days` holds ISO weekdays (1 = Monday ... 7 = Sunday)
-- for weekly and every-other-week series. Empty keeps the old rule (the first meeting's weekday).
-- Safe to run more than once.

alter table event_series add column if not exists days smallint[] not null default '{}';
alter table event_series drop constraint if exists event_series_days_check;
alter table event_series add constraint event_series_days_check check (days <@ array[1,2,3,4,5,6,7]::smallint[]);

create or replace function event_series_on(s event_series, d date)
returns boolean language sql immutable set search_path = public as $$
  select d >= s.first_day and (s.until is null or d <= s.until) and not (d = any(coalesce(s.skips, '{}'))) and case s.freq
    when 'once' then d = s.first_day
    when 'daily' then true
    when 'weekdays' then extract(isodow from d) between 1 and 5
    when 'weekly' then case when cardinality(s.days) > 0
      then extract(isodow from d)::smallint = any(s.days)
      else extract(isodow from d) = extract(isodow from s.first_day) end
    when 'biweekly' then case when cardinality(s.days) > 0
      -- every other week, counted in Monday-to-Sunday weeks from the first meeting's week
      then extract(isodow from d)::smallint = any(s.days)
        and ((date_trunc('week', d)::date - date_trunc('week', s.first_day)::date) / 7) % 2 = 0
      else extract(isodow from d) = extract(isodow from s.first_day) and ((d - s.first_day) / 7) % 2 = 0 end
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
