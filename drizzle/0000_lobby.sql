CREATE TABLE lobby_rooms (
 id TEXT PRIMARY KEY,
 account TEXT NOT NULL,
 owner_key TEXT NOT NULL,
 lease TEXT NOT NULL,
 until_ms INTEGER NOT NULL,
 approved_guest TEXT
);
--> statement-breakpoint
CREATE TABLE lobby_requests (
 room_id TEXT PRIMARY KEY REFERENCES lobby_rooms(id) ON DELETE CASCADE,
 attempt TEXT NOT NULL,
 guest_key TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','approved','offered','answered','connected','rejected')),
 expires INTEGER NOT NULL,
 offer TEXT,
 answer TEXT
);
--> statement-breakpoint
CREATE INDEX lobby_requests_expiry ON lobby_requests(expires);
