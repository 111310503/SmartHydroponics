CREATE TABLE IF NOT EXISTS board_posts (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, day TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL,
 photo TEXT, revision INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL,
 deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS board_posts_day ON board_posts(day,deleted,updated);
