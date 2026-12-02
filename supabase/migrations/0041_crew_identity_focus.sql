-- Busmo Crew: owner-set focus for each crew member ("what should they do for me").
ALTER TABLE crew_identities ADD COLUMN IF NOT EXISTS focus text;
