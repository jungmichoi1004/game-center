-- 불사의 문 서버 DB (gate-of-wisdom-db) — brain-touch-games-db 와 완전히 별도
-- 수행자: 손님(기기)으로 시작, 회원 입장권을 받으면 world_sub 가 붙는다
CREATE TABLE IF NOT EXISTS players (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  world_sub   TEXT UNIQUE,                 -- 원브레인월드 회원 번호 대신 쓰는 sub (손님이면 NULL)
  nickname    TEXT,
  char_id     TEXT,
  credits     INTEGER NOT NULL DEFAULT 0,  -- 불사의 문 장부 합계 (credit_ledger 합과 같음)
  journeys    INTEGER NOT NULL DEFAULT 0,
  best_sec    INTEGER,
  created_at  INTEGER NOT NULL,
  last_at     INTEGER NOT NULL
);
-- 기기 토큰(원문은 기기에만, 여기에는 sha256 만)
CREATE TABLE IF NOT EXISTS tokens (
  token_hash  TEXT PRIMARY KEY,
  player_id   INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  last_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tokens_player ON tokens(player_id);
-- 여정 한 번 = 한 줄 (기기가 만든 id 로 같은 여정이 두 번 들어오지 않게)
CREATE TABLE IF NOT EXISTS journeys (
  id          TEXT PRIMARY KEY,
  player_id   INTEGER NOT NULL,
  at          INTEGER NOT NULL,
  sec         INTEGER NOT NULL,
  lotus       INTEGER NOT NULL,
  items       TEXT NOT NULL,               -- {"golden":1,"gem":2,...}
  credit      INTEGER NOT NULL,            -- 서버가 다시 계산한 값
  char_id     TEXT,
  ver         TEXT
);
CREATE INDEX IF NOT EXISTS idx_journeys_player ON journeys(player_id, at);
-- 크레딧 장부 (나중에 월드 지급을 켜면 world_sent 로 보낸 것 표시)
CREATE TABLE IF NOT EXISTS credit_ledger (
  ref         TEXT PRIMARY KEY,            -- journey:<id>
  player_id   INTEGER NOT NULL,
  amount      INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  at          INTEGER NOT NULL,
  world_sent  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ledger_player ON credit_ledger(player_id);
-- 문제 풀이 기록(정답률 살피기)
CREATE TABLE IF NOT EXISTS quiz_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id   INTEGER NOT NULL,
  journey_id  TEXT NOT NULL,
  qid         TEXT NOT NULL,
  ok          INTEGER NOT NULL,
  tries       INTEGER NOT NULL,
  hints       INTEGER NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quiz_qid ON quiz_log(qid);
-- 「이 문제가 이상해요」
CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id   INTEGER NOT NULL,
  qid         TEXT NOT NULL,
  version     INTEGER,
  reason      TEXT NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_qid ON reports(qid);
