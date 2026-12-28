-- 80mm printers print 72 mm wide (the driver's paper size is 72 mm x 3276 mm). Bills now use a page of that width
-- with a small left space, instead of an 80 mm page that was indented on the left and cut on the right.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS receipt_paper_mm NUMERIC(4,1) NOT NULL DEFAULT 72;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'settings' AND column_name = 'receipt_tuned_v3') THEN
    ALTER TABLE settings ADD COLUMN receipt_tuned_v3 BOOLEAN NOT NULL DEFAULT TRUE;
    UPDATE settings SET receipt_left_mm = 1 WHERE receipt_left_mm = 4;
    UPDATE settings SET receipt_width_mm = 69 WHERE receipt_width_mm IN (66, 68);
  END IF;
END $$;
ALTER TABLE settings ALTER COLUMN receipt_left_mm SET DEFAULT 1;
ALTER TABLE settings ALTER COLUMN receipt_width_mm SET DEFAULT 69;
