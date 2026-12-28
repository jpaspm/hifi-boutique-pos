-- Customer address with Tamil Nadu village / town, district and pincode. Safe to run more than once.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS address  TEXT;   -- door no / street
ALTER TABLE customers ADD COLUMN IF NOT EXISTS area     TEXT;   -- village / town
ALTER TABLE customers ADD COLUMN IF NOT EXISTS district TEXT;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS pincode  TEXT;
CREATE INDEX IF NOT EXISTS customers_area_idx ON customers (lower(area));
-- The shop's own district: its villages are listed first when searching
ALTER TABLE settings ADD COLUMN IF NOT EXISTS store_district TEXT NOT NULL DEFAULT 'Namakkal';
