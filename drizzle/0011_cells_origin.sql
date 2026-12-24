ALTER TABLE cell_flights ADD COLUMN origin TEXT;
--> statement-breakpoint
ALTER TABLE cell_pilots ADD COLUMN origin TEXT;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cell_flights_origin ON cell_flights(origin,expires);
