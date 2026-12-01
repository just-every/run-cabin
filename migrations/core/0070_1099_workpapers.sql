CREATE TABLE cb_1099_payments (
 id TEXT PRIMARY KEY, paid_on TEXT NOT NULL, evidence_key TEXT NOT NULL UNIQUE,
 data TEXT NOT NULL CHECK(json_valid(data))
);
CREATE INDEX cb_1099_payments_by_date ON cb_1099_payments(paid_on,id);

CREATE TABLE cb_1099_reviews (
 source_id TEXT PRIMARY KEY, tax_year TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data))
);
CREATE INDEX cb_1099_reviews_by_year ON cb_1099_reviews(tax_year);

CREATE TABLE cb_1099_exports (
 id TEXT PRIMARY KEY, tax_year TEXT NOT NULL, digest TEXT NOT NULL, frozen_at TEXT NOT NULL,
 frozen_by TEXT NOT NULL, csv TEXT NOT NULL, UNIQUE(tax_year,digest)
);
CREATE TRIGGER cb_1099_export_no_update BEFORE UPDATE ON cb_1099_exports
 BEGIN SELECT RAISE(ABORT,'Frozen accountant CSVs are immutable'); END;
