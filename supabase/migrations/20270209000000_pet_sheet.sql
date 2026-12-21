-- Pet-sitter sheet: details a sitter, boarder or emergency vet needs. All optional; owner-only like the rest of
-- the pets tables (RLS "own pets" already covers these columns). Printed or saved as a PDF from the app; never sent to Claude.
alter table pets add column if not exists microchip text check (microchip is null or length(microchip) <= 60);
alter table pets add column if not exists vet_clinic text check (vet_clinic is null or length(vet_clinic) <= 120);
alter table pets add column if not exists vet_phone text check (vet_phone is null or length(vet_phone) <= 40);
alter table pets add column if not exists emergency_contact text check (emergency_contact is null or length(emergency_contact) <= 200);
alter table pets add column if not exists feeding text check (feeding is null or length(feeding) <= 1000);
alter table pets add column if not exists sitter_notes text check (sitter_notes is null or length(sitter_notes) <= 2000);
notify pgrst, 'reload schema';
