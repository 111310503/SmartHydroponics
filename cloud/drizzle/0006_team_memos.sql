CREATE TABLE IF NOT EXISTS team_memos (
 id TEXT PRIMARY KEY, day TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL,
 photo TEXT, revision INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL,
 deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS team_memos_day ON team_memos(day,deleted,updated);
