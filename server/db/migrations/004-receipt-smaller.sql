-- Bills ~4% smaller (text 12 -> 11.5 px, width 68 -> 66 mm) so bold text isn't trimmed.
-- Runs once: only values still at the old defaults are changed, so later choices in Settings are kept.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'settings' AND column_name = 'receipt_tuned_v2') THEN
    ALTER TABLE settings ADD COLUMN receipt_tuned_v2 BOOLEAN NOT NULL DEFAULT TRUE;
    UPDATE settings SET receipt_font_size = 11.5 WHERE receipt_font_size = 12;
    UPDATE settings SET receipt_width_mm = 66 WHERE receipt_width_mm = 68;
  END IF;
END $$;
ALTER TABLE settings ALTER COLUMN receipt_font_size SET DEFAULT 11.5;
ALTER TABLE settings ALTER COLUMN receipt_width_mm SET DEFAULT 66;
