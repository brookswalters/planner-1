-- Money → Tax pack: which categories go in each tax group, and the forms you've ticked off each year.
-- Owner-only (money_settings already is). Safe to run twice.

alter table money_settings add column if not exists tax_groups jsonb not null default '{}'::jsonb;
alter table money_settings add column if not exists tax_checks jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
