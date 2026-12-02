CREATE TABLE cb_reservation_api_credentials (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  operator_version INTEGER NOT NULL,
  member_id TEXT NOT NULL REFERENCES cb_members(id) ON DELETE CASCADE,
  member_version INTEGER NOT NULL,
  property_id TEXT NOT NULL REFERENCES cb_properties(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
