CREATE TABLE IF NOT EXISTS cell_career_codes (
 career TEXT PRIMARY KEY, lookup TEXT NOT NULL UNIQUE, sealed TEXT NOT NULL, expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cell_career_codes_expires ON cell_career_codes(expires);
