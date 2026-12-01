CREATE TABLE cb_message_attachments (
 id TEXT PRIMARY KEY,
 message_id TEXT NOT NULL REFERENCES cb_records(id) ON DELETE CASCADE,
 sha256 TEXT NOT NULL,
 bytes BLOB NOT NULL
);
CREATE INDEX cb_message_attachments_message ON cb_message_attachments(message_id);
