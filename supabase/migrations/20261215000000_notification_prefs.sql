-- Notification preferences. Safe to run more than once.
alter table profiles add column if not exists reminders_on boolean not null default true;
alter table profiles add column if not exists quiet_start time;      -- e.g. 21:30; null = no quiet hours
alter table profiles add column if not exists quiet_end time;        -- e.g. 07:00 (may be "next morning")
alter table profiles add column if not exists daily_cap int not null default 4;
alter table profiles add column if not exists weekly_day int;        -- 0 = Mon … 6 = Sun; null = off
alter table profiles add column if not exists weekly_time time;
alter table profiles add column if not exists last_weekly_on date;

-- The cap can be lowered, never raised past 4.
alter table profiles drop constraint if exists profiles_daily_cap_range;
alter table profiles add constraint profiles_daily_cap_range check (daily_cap between 1 and 4);
alter table profiles drop constraint if exists profiles_weekly_day_range;
alter table profiles add constraint profiles_weekly_day_range check (weekly_day is null or weekly_day between 0 and 6);
