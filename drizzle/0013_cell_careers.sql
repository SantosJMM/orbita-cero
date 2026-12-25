CREATE TABLE IF NOT EXISTS cell_careers (
 id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, name TEXT NOT NULL,
 flight TEXT, seat TEXT, claim INTEGER NOT NULL DEFAULT 0, claimed INTEGER NOT NULL,
 base TEXT, state TEXT, updated INTEGER NOT NULL,
 points INTEGER NOT NULL DEFAULT 0, kills INTEGER NOT NULL DEFAULT 0, deaths INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cell_careers_flight ON cell_careers(flight);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cell_careers_ranking ON cell_careers(points DESC,kills DESC,deaths) WHERE kills>0;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cell_careers_unused ON cell_careers(updated) WHERE state IS NULL;
--> statement-breakpoint
ALTER TABLE cell_pilots ADD COLUMN career TEXT;
