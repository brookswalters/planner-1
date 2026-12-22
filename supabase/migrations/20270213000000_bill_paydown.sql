-- Bills with a balance: paying a bill that's linked to a payment plan or loan lowers what's left on it,
-- and un-marking it puts the amount back. Works for Money's Paid check and for checking off a "Pay ..." task.
-- Credit cards aren't touched (their balance comes from statements). Owner-only (runs as you). Safe to run twice.
create or replace function money_entry_paydown() returns trigger
language plpgsql security invoker set search_path = public as $$
declare amt numeric := abs(coalesce(new.amount, 0));
begin
  if new.account_id is null or amt = 0 or new.done is not distinct from old.done then return new; end if;
  update accounts a
     set balance = case when new.done then greatest(0, coalesce(a.balance, 0) - amt) else coalesce(a.balance, 0) + amt end,
         as_of = (now() at time zone 'America/Chicago')::date
   where a.id = new.account_id and a.user_id = new.user_id and a.kind in ('plan', 'loan');
  return new;
end $$;
drop trigger if exists money_entries_paydown on money_entries;
create trigger money_entries_paydown after update of done on money_entries
  for each row execute function money_entry_paydown();
