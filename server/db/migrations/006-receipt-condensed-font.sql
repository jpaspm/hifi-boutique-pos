-- Bills in a condensed bold font (more characters per line), and the right edge 2 mm further in, because
-- the printable width is a little less than the driver's 72 mm. Runs once; later choices in Settings are kept.
ALTER TABLE settings ADD COLUMN IF NOT EXISTS receipt_font_face TEXT NOT NULL DEFAULT 'CONDENSED';  -- CONDENSED / ARIAL / MONO
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'settings' AND column_name = 'receipt_tuned_v4') THEN
    ALTER TABLE settings ADD COLUMN receipt_tuned_v4 BOOLEAN NOT NULL DEFAULT TRUE;
    UPDATE settings SET receipt_width_mm = 67 WHERE receipt_width_mm = 69;
    UPDATE settings SET receipt_font_size = 12.5 WHERE receipt_font_size = 11.5;  -- condensed text is narrower, so it can be a touch taller
  END IF;
END $$;
ALTER TABLE settings ALTER COLUMN receipt_width_mm SET DEFAULT 67;
ALTER TABLE settings ALTER COLUMN receipt_font_size SET DEFAULT 12.5;
