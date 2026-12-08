-- Vet follow-up flag. '' = none, 'needed' = remember to text or email the vet,
-- 'contacted' = the vet has been reached and the team is waiting on an answer.
-- Lives on the animal row, so closing the case removes it.
ALTER TABLE animals ADD COLUMN vet_status TEXT NOT NULL DEFAULT '' CHECK(vet_status IN ('','needed','contacted'));
ALTER TABLE animals ADD COLUMN vet_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE animals ADD COLUMN vet_flagged_on TEXT NOT NULL DEFAULT '';
ALTER TABLE animals ADD COLUMN vet_contacted_on TEXT NOT NULL DEFAULT '';
