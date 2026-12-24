-- Work schedule: your hours and lunch, the on-call rotation and the patching rotation, so the app can plan a day
-- around meetings and mark on-call weeks and patching Sundays. Owner-only like the rest of work_settings.
-- Safe to run twice.
alter table work_settings add column if not exists work_start time not null default '08:00';
alter table work_settings add column if not exists work_end time not null default '16:00';
alter table work_settings add column if not exists lunch_at time default '12:00';           -- null = no lunch block
alter table work_settings add column if not exists lunch_min int not null default 30;
alter table work_settings add column if not exists oncall_every_weeks int not null default 3;
alter table work_settings add column if not exists oncall_next date;                         -- the Monday your next on-call week starts
alter table work_settings add column if not exists oncall_start time not null default '13:00'; -- Monday afternoon
alter table work_settings add column if not exists patch_every_months int not null default 3;
alter table work_settings add column if not exists patch_nth int not null default 3;          -- 3rd ...
alter table work_settings add column if not exists patch_weekday int not null default 0;      -- ... Sunday (0 = Sunday)
alter table work_settings add column if not exists patch_next date;                           -- the next patching day
alter table work_settings add column if not exists patch_start time;
alter table work_settings add column if not exists patch_end time;
-- Exact patching days when they don't follow a rule (from the team schedule); when set, they're used instead.
alter table work_settings add column if not exists patch_dates date[] not null default '{}';

alter table work_settings drop constraint if exists work_settings_schedule_ok;
alter table work_settings add constraint work_settings_schedule_ok check (
  work_end > work_start
  and lunch_min between 0 and 180
  and oncall_every_weeks between 1 and 52
  and patch_every_months between 1 and 12
  and patch_nth between 1 and 5
  and patch_weekday between 0 and 6
);
notify pgrst, 'reload schema';
