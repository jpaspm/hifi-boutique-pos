-- Upgrade an existing database (data is kept). Safe to run more than once.
-- 1. Fabric sold by the metre: a unit on each product, and quantities with decimals.
ALTER TABLE products ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'PCS' CHECK (unit IN ('PCS','MTR'));
ALTER TABLE variants ALTER COLUMN stock TYPE NUMERIC(12,3), ALTER COLUMN low_stock_threshold TYPE NUMERIC(12,3);
ALTER TABLE invoice_items ALTER COLUMN qty TYPE NUMERIC(12,3), ALTER COLUMN returned_qty TYPE NUMERIC(12,3);
ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'PCS';
ALTER TABLE purchase_items ALTER COLUMN qty TYPE NUMERIC(12,3);
ALTER TABLE stock_movements ALTER COLUMN qty_change TYPE NUMERIC(12,3), ALTER COLUMN stock_after TYPE NUMERIC(12,3);
-- 2. Small jewellery tags: tag layout and sideways printing.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS label_style TEXT NOT NULL DEFAULT 'GARMENT' CHECK (label_style IN ('GARMENT','JEWELLERY'));
ALTER TABLE settings ADD COLUMN IF NOT EXISTS label_rotate BOOLEAN NOT NULL DEFAULT FALSE;
