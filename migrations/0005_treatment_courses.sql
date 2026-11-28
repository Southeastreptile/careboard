-- Optional last day for a treatment course (YYYY-MM-DD, '' = no end).
-- When a reminder's next date passes this day it is switched off automatically.
ALTER TABLE tasks ADD COLUMN ends_on TEXT NOT NULL DEFAULT '';
