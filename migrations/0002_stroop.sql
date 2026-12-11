-- BRAIN TOUCH : STROOP — sessions (server seed + verified replay) and per-stage progress.

CREATE TABLE IF NOT EXISTS stroop_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  stage INTEGER NOT NULL,
  seed INTEGER NOT NULL,
  engine_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',   -- open | verified | rejected
  reject_reason TEXT,
  started_at INTEGER NOT NULL,
  submitted_at INTEGER,
  score INTEGER,
  stars INTEGER,
  passed INTEGER,
  accuracy REAL,
  avg_rt INTEGER,
  congruent_rt INTEGER,
  incongruent_rt INTEGER,
  interference_ms INTEGER,
  switch_cost_ms INTEGER,
  nogo_total INTEGER,
  nogo_pressed INTEGER,
  memory_total INTEGER,
  memory_correct INTEGER,
  focus INTEGER,
  max_combo INTEGER,
  hearts_left INTEGER,
  xp_awarded INTEGER,
  day TEXT,
  week TEXT,
  month TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_ss_user ON stroop_sessions(user_id, status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_ss_day ON stroop_sessions(status, day);
CREATE INDEX IF NOT EXISTS idx_ss_week ON stroop_sessions(status, week);
CREATE INDEX IF NOT EXISTS idx_ss_month ON stroop_sessions(status, month);

-- Best result per stage. A stage N+1 session can only be created when
-- stage N best_score >= its pass target (enforced in the API).
CREATE TABLE IF NOT EXISTS stroop_progress (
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
