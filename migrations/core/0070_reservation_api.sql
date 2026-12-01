CREATE TABLE cb_reservation_api_credentials (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  operator_version INTEGER NOT NULL,
  member_id TEXT NOT NULL,
  member_version INTEGER NOT NULL,
  property_id TEXT NOT NULL,
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
