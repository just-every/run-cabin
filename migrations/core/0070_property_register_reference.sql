ALTER TABLE cb_properties ADD COLUMN register_reference TEXT
  CHECK (register_reference IS NULL OR length(register_reference) BETWEEN 1 AND 80);
