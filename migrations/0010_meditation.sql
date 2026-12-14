-- 포켓명상(함께 숨쉬기): 한 판 기록
CREATE TABLE IF NOT EXISTS meditation_sessions (
  id TEXT PRIMARY KEY,                 -- randomToken
  user_id INTEGER NOT NULL,
  program TEXT NOT NULL,               -- box | breathing_478 | bhramari | sigh
  started_at INTEGER NOT NULL,         -- 서버 시각(ms): 함께 시작한 숨의 처음
  last_beat INTEGER NOT NULL,
  beats INTEGER NOT NULL DEFAULT 0,
  ended_at INTEGER,
  sec INTEGER,                         -- 실제 함께한 초 (서버 계산)
  completed INTEGER NOT NULL DEFAULT 0,
  max_together INTEGER NOT NULL DEFAULT 1,   -- 그 판에서 가장 많이 함께한 인원(나 포함)
  together_ids TEXT,                   -- 함께한 user_id JSON (최대 30, 마침 화면용)
  status TEXT NOT NULL DEFAULT 'open', -- open | done | left
  day TEXT, week TEXT, month TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_ms_user ON meditation_sessions(user_id, day);

-- 포켓명상: 지금 방에 있는 사람 (회원당 1행)
CREATE TABLE IF NOT EXISTS meditation_presence (
  user_id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  program TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'breathing',  -- preparing | breathing | resting
  anon INTEGER NOT NULL DEFAULT 0,          -- 이름 없이 함께하기
  joined_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mp_room ON meditation_presence(program, last_seen);
