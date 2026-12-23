CREATE TABLE IF NOT EXISTS cell_flights (
 id TEXT PRIMARY KEY, invite_hash TEXT NOT NULL, leader TEXT, epoch INTEGER NOT NULL DEFAULT 1,
 lease_until INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL, checkpoint TEXT, seq INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS cell_pilots (
 flight TEXT NOT NULL REFERENCES cell_flights(id) ON DELETE CASCADE,
 id TEXT NOT NULL, key_hash TEXT NOT NULL, name TEXT NOT NULL, weapon TEXT NOT NULL,
 status TEXT NOT NULL, joined INTEGER NOT NULL, seen INTEGER NOT NULL, connection TEXT NOT NULL,
 commands TEXT NOT NULL DEFAULT '[]', command_seq INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(flight,id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS cell_pilots_live ON cell_pilots(flight,status,seen);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS cell_signals (
 flight TEXT NOT NULL REFERENCES cell_flights(id) ON DELETE CASCADE,
 epoch INTEGER NOT NULL, sender TEXT NOT NULL, recipient TEXT NOT NULL,
 sender_conn TEXT NOT NULL, recipient_conn TEXT NOT NULL, description TEXT NOT NULL,
 PRIMARY KEY(flight,epoch,sender,recipient)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS cell_creation_budget (identity TEXT NOT NULL,bucket INTEGER NOT NULL,uses INTEGER NOT NULL,PRIMARY KEY(identity,bucket));
