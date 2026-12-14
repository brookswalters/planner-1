-- Phase 3: Sports cards, bridged to Card Vault (the separate card app, its own Supabase project).
-- Card Vault stays where cards are kept, priced, listed and sold. Life Hub reads its selling queue on the
-- server and turns each sold-but-not-shipped card or lot into a "Ship ..." task in the Cards area.
-- card_ref is "sale:<Card Vault sales id>" or "lot:<Card Vault sale_lots id>". Safe to run more than once.

alter table tasks add column if not exists card_ref text;
create unique index if not exists tasks_card_ref_open on tasks (user_id, card_ref)
  where card_ref is not null and status in ('todo','doing');
