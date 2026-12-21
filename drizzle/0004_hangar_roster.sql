ALTER TABLE hangar_presence ADD COLUMN callsign TEXT DEFAULT NULL;
--> statement-breakpoint
ALTER TABLE hangar_presence ADD COLUMN hangar_until_ms INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE hangar_presence ADD COLUMN flight_until_ms INTEGER NOT NULL DEFAULT 0;
