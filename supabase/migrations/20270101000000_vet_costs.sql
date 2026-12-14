-- Hank: vet costs to Money. A vet visit can carry a cost; with Money set up, the cost becomes a
-- spending transaction (category "Pets" unless you pick another), kept in step when the visit changes
-- and removed with it. If the card charge already came in (Rocket Money CSV), the visit links to that
-- transaction instead, so nothing is counted twice. Owner-only, like Hank and Money. Safe to run more than once.

alter table pet_vet_visits add column if not exists cost numeric(10,2) check (cost is null or (cost >= 0 and cost < 100000));
alter table pet_vet_visits add column if not exists transaction_id uuid references transactions on delete set null;
alter table pets add column if not exists money_category text check (money_category is null or length(btrim(money_category)) between 1 and 60);

-- The transaction the app made for a visit is marked with import_key 'vet:<visit id>'. Only that one
-- is ever changed or removed here; a linked card charge is left alone.

-- Put a visit's cost in Money (or update / remove the app-made entry). Returns the linked transaction.
create or replace function vet_cost_to_money(p_visit uuid, p_category text default null) returns uuid
language plpgsql security invoker set search_path = public as $$
declare v pet_vet_visits; p pets; key text; cat text; tid uuid; linked transactions;
begin
  select * into v from pet_vet_visits where id = p_visit;
  if not found then raise exception 'visit not found'; end if;
  select * into p from pets where id = v.pet_id;
  key := 'vet:' || v.id;
  cat := coalesce(nullif(btrim(p_category), ''), p.money_category, 'Pets');
  if v.transaction_id is not null then
    select * into linked from transactions where id = v.transaction_id;
    if found and linked.import_key is distinct from key then
      return linked.id;  -- linked to the real card charge: nothing to make
    end if;
  end if;
  if coalesce(v.cost, 0) = 0 then
    delete from transactions where user_id = v.user_id and import_key = key;
    update pet_vet_visits set transaction_id = null where id = v.id;
    return null;
  end if;
  insert into transactions (user_id, posted_on, description, category, amount, source, import_key)
  values (v.user_id, v.visit_on, left('Vet: ' || v.reason || ' (' || p.name || ')', 200), cat, -v.cost, 'manual', key)
  on conflict (user_id, import_key) do update
    set posted_on = excluded.posted_on, description = excluded.description, category = excluded.category, amount = excluded.amount
  returning id into tid;
  update pet_vet_visits set transaction_id = tid where id = v.id;
  if p_category is not null and nullif(btrim(p_category), '') is not null then
    update pets set money_category = btrim(p_category) where id = p.id;
  end if;
  return tid;
end $$;

-- Use the card charge that came in from the bank instead of the app-made entry.
create or replace function vet_link_charge(p_visit uuid, p_txn uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v pet_vet_visits; t transactions;
begin
  select * into v from pet_vet_visits where id = p_visit;
  if not found then raise exception 'visit not found'; end if;
  select * into t from transactions where id = p_txn and user_id = v.user_id;
  if not found then raise exception 'transaction not found'; end if;
  delete from transactions where user_id = v.user_id and import_key = 'vet:' || v.id and id <> p_txn;
  update pet_vet_visits set transaction_id = p_txn, cost = coalesce(cost, -t.amount) where id = v.id;
end $$;

-- Deleting a visit takes its app-made Money entry with it (never a linked card charge).
create or replace function vet_visit_deleted() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  delete from transactions where user_id = old.user_id and import_key = 'vet:' || old.id;
  return old;
end $$;
drop trigger if exists pet_vet_visits_deleted on pet_vet_visits;
create trigger pet_vet_visits_deleted after delete on pet_vet_visits
  for each row execute function vet_visit_deleted();
