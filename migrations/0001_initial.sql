-- SERC Careboard D1 schema v0.2. No collection or release location fields.
-- Apply once to the Cloudflare D1 database named serc-careboard-db.
CREATE TABLE IF NOT EXISTS animals (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 species TEXT NOT NULL,
 quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity >= 0),
 wrmd_case TEXT NOT NULL DEFAULT '',
 intake_date TEXT NOT NULL DEFAULT '',
 housing TEXT NOT NULL DEFAULT '',
 contact_name TEXT NOT NULL DEFAULT '',
 contact_phone TEXT NOT NULL DEFAULT '',
 notes TEXT NOT NULL DEFAULT '',
 verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN (0,1)),
 legacy_care_notes TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
 id TEXT PRIMARY KEY,
 animal_id TEXT NOT NULL REFERENCES animals(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 category TEXT NOT NULL,
 interval_days INTEGER NOT NULL DEFAULT 0 CHECK(interval_days BETWEEN 0 AND 365),
 next_due TEXT NOT NULL,
 instructions TEXT NOT NULL DEFAULT '',
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
 id TEXT PRIMARY KEY,
 animal_id TEXT NOT NULL REFERENCES animals(id) ON DELETE CASCADE,
 task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
 category TEXT NOT NULL,
 detail TEXT NOT NULL,
 recorded_by TEXT NOT NULL DEFAULT '',
 source TEXT NOT NULL DEFAULT 'manual',
 occurred_at TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(active, next_due);
CREATE INDEX IF NOT EXISTS idx_tasks_animal ON tasks(animal_id);
CREATE INDEX IF NOT EXISTS idx_events_animal ON events(animal_id, occurred_at);
