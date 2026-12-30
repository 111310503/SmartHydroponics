ALTER TABLE water ADD COLUMN tower TEXT CHECK(tower IN ('A','B'));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS water_by_tower ON water(tower,measured_at DESC,id DESC);
