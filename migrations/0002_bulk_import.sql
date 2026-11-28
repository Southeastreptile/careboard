-- Apply locally for review. Apply to production only as part of a reviewed release.
-- Existing animal records and care schedules remain intact.
ALTER TABLE animals ADD COLUMN classification TEXT NOT NULL DEFAULT 'Rehabilitation'
 CHECK(classification IN ('Rehabilitation','Permanent Ambassador'));
ALTER TABLE animals ADD COLUMN record_type TEXT NOT NULL DEFAULT 'Individual'
 CHECK(record_type IN ('Individual','Hatchling group','Group'));
UPDATE animals SET record_type='Group' WHERE quantity>1;

-- A monotonic revision makes approval stale after any roster edit, including a
-- concurrent manual addition. Triggers also cover existing API write paths.
CREATE TABLE import_roster_revision (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL);
INSERT INTO import_roster_revision VALUES (1,0);
CREATE TRIGGER import_animals_insert AFTER INSERT ON animals BEGIN
 UPDATE import_roster_revision SET version=version+1 WHERE id=1;
END;
CREATE TRIGGER import_animals_update AFTER UPDATE ON animals BEGIN
 UPDATE import_roster_revision SET version=version+1 WHERE id=1;
END;
CREATE TRIGGER import_animals_delete AFTER DELETE ON animals BEGIN
 UPDATE import_roster_revision SET version=version+1 WHERE id=1;
END;
-- Contains only validated allowlisted animal fields, never original CSV or care.
CREATE TABLE import_previews (
 token TEXT PRIMARY KEY,
 rows_json TEXT NOT NULL,
 roster_version INTEGER NOT NULL,
 expires_at TEXT NOT NULL,
 claim TEXT NOT NULL DEFAULT ''
);
CREATE INDEX import_previews_expiry ON import_previews(expires_at);
