-- v30 5단계 다자간 지혜 경주(원본 지시서 §41, §60): 2~8인 경기방 · 서버 기준 시각 · 서버가 검증한 순위
CREATE TABLE IF NOT EXISTS races (
  code        TEXT PRIMARY KEY,            -- 함께 들어오는 경기방 번호(5자, 헷갈리는 글자 뺌)
  host_id     INTEGER NOT NULL,            -- 방을 만든 수행자(출발 버튼)
  world       INTEGER NOT NULL,            -- 달릴 세계(길 모양·문제)
  seed        INTEGER NOT NULL DEFAULT 0,  -- 모두에게 같은 물음 차례를 주는 씨앗(출발 때 정함)
  state       TEXT NOT NULL,               -- lobby / run / done
  created_at  INTEGER NOT NULL,
  start_at    INTEGER,                     -- 서버 시각. 이때 모두 함께 출발
  end_at      INTEGER,
  next_code   TEXT                         -- 재경주 방
);
CREATE INDEX IF NOT EXISTS idx_races_host ON races(host_id, created_at);
CREATE TABLE IF NOT EXISTS race_players (
  code        TEXT NOT NULL,
  player_id   INTEGER NOT NULL,
  slot        INTEGER NOT NULL,            -- 들어온 차례(출발 줄 자리)
  tag         TEXT NOT NULL,               -- 다른 참가자에게 보이는 임시 번호
  name        TEXT NOT NULL,               -- 회원 별명 또는 경기에서 쓸 이름
  char_id     TEXT NOT NULL,
  joined_at   INTEGER NOT NULL,
  d           REAL NOT NULL DEFAULT 0,     -- 길 위 거리(서버가 빠르기를 확인해 자름)
  x           REAL NOT NULL DEFAULT 0,
  clip        TEXT NOT NULL DEFAULT 'walk',
  phase       TEXT NOT NULL DEFAULT 'lobby', -- lobby / run / quiz / sit / ask / done
  at          INTEGER NOT NULL,            -- 마지막 소식(서버 시각)
  finish_ms   INTEGER,                     -- 출발부터 도착까지(ms, 서버 시각 기준)
  misses      INTEGER NOT NULL DEFAULT 0,
  hints       INTEGER NOT NULL DEFAULT 0,
  asks        INTEGER NOT NULL DEFAULT 0,
  flags       INTEGER NOT NULL DEFAULT 0,  -- 너무 빠른 이동 등 이상한 기록 횟수
  left_at     INTEGER,
  PRIMARY KEY (code, player_id)
);
CREATE TABLE IF NOT EXISTS race_cheers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL,
  from_tag    TEXT NOT NULL,
  from_name   TEXT NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_race_cheers ON race_cheers(code, id);
