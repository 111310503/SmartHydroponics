CREATE TABLE IF NOT EXISTS light_plan (
  tower TEXT PRIMARY KEY CHECK(tower IN ('A','B')),
  enabled INTEGER NOT NULL,
  start TEXT NOT NULL,
  stop TEXT NOT NULL
);
