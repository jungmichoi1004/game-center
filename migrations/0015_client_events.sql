-- Why a game ended / what went wrong on the player's phone (for bug reports). Kept 30 days.
CREATE TABLE IF NOT EXISTS client_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  created_at INTEGER NOT NULL,
  game TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_client_events_time ON client_events(created_at);
