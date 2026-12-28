-- 80mm bill print: darker text and adjustable width. Safe to run more than once.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS receipt_font_weight TEXT NOT NULL DEFAULT 'BOLD';   -- NORMAL / BOLD / EXTRA
ALTER TABLE settings ADD COLUMN IF NOT EXISTS receipt_font_size   NUMERIC(4,1) NOT NULL DEFAULT 12; -- px
ALTER TABLE settings ADD COLUMN IF NOT EXISTS receipt_width_mm    NUMERIC(4,1) NOT NULL DEFAULT 68; -- printed width
ALTER TABLE settings ADD COLUMN IF NOT EXISTS receipt_left_mm     NUMERIC(4,1) NOT NULL DEFAULT 4;  -- space on the left
