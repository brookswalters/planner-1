-- Renewals: documents that repeat (a license every 8 years, insurance every year), how far ahead to remind you,
-- and when you last renewed. Owner-only (documents already is). Safe to run twice.

alter table documents add column if not exists renew_months smallint check (renew_months is null or renew_months between 1 and 240);
alter table documents add column if not exists remind_days smallint check (remind_days is null or remind_days between 0 and 730);
alter table documents add column if not exists renewed_on date;

notify pgrst, 'reload schema';
