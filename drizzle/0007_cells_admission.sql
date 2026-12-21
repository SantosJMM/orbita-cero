ALTER TABLE cells_relay ADD COLUMN guest_account TEXT;
ALTER TABLE cells_relay ADD COLUMN request_account TEXT;
ALTER TABLE cells_relay ADD COLUMN request_key TEXT;
ALTER TABLE cells_relay ADD COLUMN request_id TEXT;
ALTER TABLE cells_relay ADD COLUMN request_state TEXT;
ALTER TABLE cells_relay ADD COLUMN request_ms INTEGER NOT NULL DEFAULT 0;
