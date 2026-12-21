ALTER TABLE lobby_rooms ADD COLUMN deleted_ms INTEGER DEFAULT NULL;
--> statement-breakpoint
ALTER TABLE creator_audit ADD COLUMN affected INTEGER DEFAULT NULL;
--> statement-breakpoint
CREATE TABLE creator_cleanup_plans (
 id TEXT PRIMARY KEY,
 account TEXT NOT NULL,
 actor TEXT NOT NULL,
 scope TEXT NOT NULL CHECK(scope IN ('one','all')),
 expires INTEGER NOT NULL,
 confirmation TEXT
);
--> statement-breakpoint
CREATE INDEX creator_cleanup_plans_expiry ON creator_cleanup_plans(expires);
--> statement-breakpoint
CREATE TABLE creator_cleanup_targets (
 plan_id TEXT NOT NULL REFERENCES creator_cleanup_plans(id) ON DELETE CASCADE,
 room_id TEXT NOT NULL,
 was_active INTEGER NOT NULL CHECK(was_active IN (0,1)),
 PRIMARY KEY(plan_id,room_id)
);
