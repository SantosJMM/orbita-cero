CREATE TABLE hangar_presence (
 room_id TEXT NOT NULL REFERENCES lobby_rooms(id) ON DELETE CASCADE,
 node_key TEXT NOT NULL,
 area TEXT NOT NULL CHECK(area IN ('hangar','flight')),
 until_ms INTEGER NOT NULL,
 PRIMARY KEY(room_id,node_key)
);
--> statement-breakpoint
CREATE INDEX hangar_presence_expiry ON hangar_presence(until_ms);
--> statement-breakpoint
CREATE TABLE hangar_admissions (
 room_id TEXT PRIMARY KEY REFERENCES lobby_rooms(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 guest_key TEXT NOT NULL,
 callsign TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','rejected')),
 until_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX hangar_admissions_expiry ON hangar_admissions(until_ms);
