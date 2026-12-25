-- On-call swaps: weeks you traded away (skipped even though the rotation says you're on) and weeks you picked up
-- (on even though it doesn't). Each is the Monday the week starts. Owner-only like the rest of work_settings.
-- Needs the work schedule SQL (20270218000000_work_schedule.sql) first. Safe to run twice.
alter table work_settings add column if not exists oncall_skip date[] not null default '{}';
alter table work_settings add column if not exists oncall_extra date[] not null default '{}';
notify pgrst, 'reload schema';
