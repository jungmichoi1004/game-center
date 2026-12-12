-- BRAIN TOUCH : 버블바다 — sessions (server seed + verified replay), per-stage progress, pearls & help items.
CREATE TABLE IF NOT EXISTS bubble_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  stage INTEGER NOT NULL,              -- 0 = 오늘의 바다 (daily)
  seed INTEGER NOT NULL,
  engine_version TEXT NOT NULL,
  boosters TEXT NOT NULL DEFAULT '',   -- comma list of help items used (rainbow,shuffle,plus)
  status TEXT NOT NULL DEFAULT 'open', -- open | verified | rejected
  reject_reason TEXT,
  started_at INTEGER NOT NULL,
  submitted_at INTEGER,
  score INTEGER,
  stars INTEGER,
  passed INTEGER,
  chains INTEGER,
  longest INTEGER,
  pops INTEGER,
  moves INTEGER,
  avg_ms INTEGER,
  clam_ok INTEGER,
  clam_miss INTEGER,
  bombs INTEGER,
  ink_cleared INTEGER,
  fevers INTEGER,
  mission_done INTEGER,
  boss_win INTEGER,
  xp_awarded INTEGER,
  pearls_awarded INTEGER,
  challenge_date TEXT,
  day TEXT, week TEXT, month TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_bs_user ON bubble_sessions(user_id, status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_bs_day ON bubble_sessions(status, day);
CREATE INDEX IF NOT EXISTS idx_bs_week ON bubble_sessions(status, week);
CREATE INDEX IF NOT EXISTS idx_bs_month ON bubble_sessions(status, month);
CREATE INDEX IF NOT EXISTS idx_bs_daily ON bubble_sessions(status, challenge_date);

CREATE TABLE IF NOT EXISTS bubble_progress (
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

-- 진주(게임 안 보상, 크레딧과 무관)와 도움 아이템 보유 수
CREATE TABLE IF NOT EXISTS bubble_wallet (
  user_id INTEGER PRIMARY KEY,
  pearls INTEGER NOT NULL DEFAULT 0,
  rainbow INTEGER NOT NULL DEFAULT 0,
  shuffle INTEGER NOT NULL DEFAULT 0,
  plus INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
