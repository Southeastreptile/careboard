-- Derived, read-only summaries. Never an archive: clear on EVERY relevant write,
-- including case removal, so closed animals and edited reports cannot linger.
CREATE TABLE care_insights_cache (
 id INTEGER PRIMARY KEY CHECK(id=1),
 input_hash TEXT NOT NULL,
 output_json TEXT NOT NULL,
 generated_at TEXT NOT NULL
);
-- Cost/concurrency guard shared by Worker isolates; contains no care text.
CREATE TABLE care_insights_runtime (
 id INTEGER PRIMARY KEY CHECK(id=1),
 token TEXT NOT NULL DEFAULT '',
 lease_until TEXT NOT NULL DEFAULT '',
 next_allowed_at TEXT NOT NULL DEFAULT ''
);
INSERT INTO care_insights_runtime(id) VALUES(1);
CREATE TRIGGER insights_animals_insert AFTER INSERT ON animals BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_animals_update AFTER UPDATE ON animals BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_animals_delete AFTER DELETE ON animals BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_events_insert AFTER INSERT ON events BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_events_update AFTER UPDATE ON events BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_events_delete AFTER DELETE ON events BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_tasks_insert AFTER INSERT ON tasks BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_tasks_update AFTER UPDATE ON tasks BEGIN DELETE FROM care_insights_cache; END;
CREATE TRIGGER insights_tasks_delete AFTER DELETE ON tasks BEGIN DELETE FROM care_insights_cache; END;
