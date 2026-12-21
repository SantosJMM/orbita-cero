CREATE TABLE hangar_wire (
 room_id TEXT PRIMARY KEY REFERENCES lobby_rooms(id) ON DELETE CASCADE,
 attempt TEXT NOT NULL,
 offer TEXT NOT NULL,
 answer TEXT,
 until_ms INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX hangar_wire_expiry ON hangar_wire(until_ms);
