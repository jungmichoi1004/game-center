-- BRAIN TOUCH : 숨은그림 — sessions (server replays the tap list), per-stage progress.
CREATE TABLE IF NOT EXISTS hidden_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  stage INTEGER NOT NULL,              -- 1..100 (홀수 틀린그림 · 짝수 숨은그림)
  scene TEXT NOT NULL,                 -- 장면 id (s01..s50)
  scene_rev INTEGER NOT NULL,
  engine_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | verified | rejected
  reject_reason TEXT,
  started_at INTEGER NOT NULL,
  submitted_at INTEGER,
  score INTEGER,
  stars INTEGER,
  cleared INTEGER,
  found INTEGER,
  wrong INTEGER,
  hints INTEGER,
  kk INTEGER,
  sec INTEGER,
  xp_awarded INTEGER,
  day TEXT, week TEXT, month TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_hs_user ON hidden_sessions(user_id, status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_hs_day ON hidden_sessions(status, day);
CREATE INDEX IF NOT EXISTS idx_hs_week ON hidden_sessions(status, week);
CREATE INDEX IF NOT EXISTS idx_hs_month ON hidden_sessions(status, month);

CREATE TABLE IF NOT EXISTS hidden_progress (
  user_id INTEGER NOT NULL,
  stage INTEGER NOT NULL,
  best_score INTEGER NOT NULL DEFAULT 0,
  stars INTEGER NOT NULL DEFAULT 0,
  plays INTEGER NOT NULL DEFAULT 0,
  kk INTEGER NOT NULL DEFAULT 0,
  best_sec INTEGER,
  cleared_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, stage),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
