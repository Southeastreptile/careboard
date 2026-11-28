-- Monitoring level is independent of Rehabilitation / Permanent Ambassador.
-- Existing animals require review; never infer routine care from a missing level.
ALTER TABLE animals ADD COLUMN care_level TEXT NOT NULL DEFAULT 'Unassigned'
 CHECK(care_level IN ('Unassigned','Green','Yellow','Red'));
