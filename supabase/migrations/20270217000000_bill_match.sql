-- Bills checkup: which bank charge a bill is (when its name doesn't match the bank's), or '-' to leave a bill
-- out of the checkup. Owner-only like the rest of money_recurring. Safe to run twice.
alter table money_recurring add column if not exists match_key text;
alter table money_recurring drop constraint if exists money_recurring_match_key_ok;
alter table money_recurring add constraint money_recurring_match_key_ok check (match_key is null or length(match_key) between 1 and 100);
notify pgrst, 'reload schema';
