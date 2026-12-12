-- BRAIN TOUCH : 기억의 마을 — sessions (server seed + verified replay) and per-stage progress.
CREATE TABLE IF NOT EXISTS memory_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  stage INTEGER NOT NULL,            -- 0 = 오늘의 기억 (daily)
  seed INTEGER NOT NULL,
  engine_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | verified | rejected
  reject_reason TEXT,
  started_at INTEGER NOT NULL,
  submitted_at INTEGER,
  score INTEGER,
  stars INTEGER,
  passed INTEGER,
  accuracy REAL,
  mem_index INTEGER,
  span_seq INTEGER,
  span_digits INTEGER,
  span_path INTEGER,
  where_units INTEGER, where_correct INTEGER,
  seq_units INTEGER, seq_correct INTEGER,
  digits_units INTEGER, digits_correct INTEGER,
  pairs_units INTEGER, pairs_correct INTEGER,
  path_units INTEGER, path_correct INTEGER,
  max_combo INTEGER,
  hearts_left INTEGER,
  xp_awarded INTEGER,
  challenge_date TEXT,
  day TEXT, week TEXT, month TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_ms_user ON memory_sessions(user_id, status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_ms_day ON memory_sessions(status, day);
CREATE INDEX IF NOT EXISTS idx_ms_week ON memory_sessions(status, week);
CREATE INDEX IF NOT EXISTS idx_ms_month ON memory_sessions(status, month);
CREATE INDEX IF NOT EXISTS idx_ms_daily ON memory_sessions(status, challenge_date);

CREATE TABLE IF NOT EXISTS memory_progress (
  user_id INTEGER NOT NULL,
  stage INTEGER NOT NULL,
  best_score INTEGER NOT NULL DEFAULT 0,
  stars INTEGER NOT NULL DEFAULT 0,
  plays INTEGER NOT NULL DEFAULT 0,
  cleared_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, stage),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
