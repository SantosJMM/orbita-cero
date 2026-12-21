CREATE TABLE creator_sessions (
 digest TEXT PRIMARY KEY,
 account TEXT NOT NULL,
 credential TEXT NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX creator_sessions_active ON creator_sessions(account,expires);
--> statement-breakpoint
CREATE TABLE creator_room_controls (
 room_id TEXT PRIMARY KEY REFERENCES lobby_rooms(id) ON DELETE CASCADE,
 account TEXT NOT NULL,
 paused INTEGER NOT NULL CHECK(paused IN (0,1)),
 changed INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE creator_audit (
 id TEXT PRIMARY KEY,
 account TEXT NOT NULL,
 action TEXT NOT NULL,
 room_id TEXT,
 at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX creator_audit_recent ON creator_audit(account,at DESC);
