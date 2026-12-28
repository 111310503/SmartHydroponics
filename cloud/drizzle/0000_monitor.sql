CREATE TABLE IF NOT EXISTS environment (
  id INTEGER PRIMARY KEY, measured_at TEXT NOT NULL,
  temperature REAL NOT NULL, humidity REAL NOT NULL, light_raw INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS water (
  id INTEGER PRIMARY KEY, measured_at TEXT NOT NULL,
  ec REAL NOT NULL, water_temperature REAL NOT NULL, ph REAL NOT NULL, note TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS env_time ON environment(measured_at DESC, id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS water_time ON water(measured_at DESC, id DESC);
