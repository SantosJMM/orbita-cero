CREATE TABLE IF NOT EXISTS cells_relay (
 id TEXT PRIMARY KEY,
 account TEXT NOT NULL,
 host_key TEXT NOT NULL,
 invite_key TEXT NOT NULL,
 guest_key TEXT,
 expires INTEGER NOT NULL,
 a_rev INTEGER NOT NULL DEFAULT 0,
 b_rev INTEGER NOT NULL DEFAULT 0,
 a_ms INTEGER NOT NULL DEFAULT 0,
 b_ms INTEGER NOT NULL DEFAULT 0,
 a_mail TEXT NOT NULL DEFAULT '{"ack":0,"frames":[]}',
 b_mail TEXT NOT NULL DEFAULT '{"ack":0,"frames":[]}'
);
CREATE INDEX IF NOT EXISTS cells_relay_account_exp ON cells_relay (account,expires);
CREATE INDEX IF NOT EXISTS cells_relay_expires ON cells_relay (expires);
