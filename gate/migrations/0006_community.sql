-- v32 7단계 공동체와 장기 성장(원본 지시서 §16~18 미완성 보충, §42~45, §62)
--  · 인연 맺기·함께 걷기(동행)·정형 말·선물·차단 · 인연의 나무 · 나만의 정원 · 기록 경주 · 공동 경주대회 · 오늘의 수행 · 공동 지혜의 문

-- 손님도 인연 목록에 보일 이름(한글·영문·숫자 1~8자). 회원은 원브레인월드 별명을 쓴다
ALTER TABLE players ADD COLUMN alias TEXT;
-- 인연에게 「지금 길 위에 있음」을 보일지(서로 켰을 때만 보임. 기본 끔)
ALTER TABLE players ADD COLUMN share_online INTEGER NOT NULL DEFAULT 0;

-- 함께 걷기: 머리 위 정형 말(번호) · 공동 지혜의 문 상태 · 숨은 세계 방
ALTER TABLE presence ADD COLUMN say INTEGER;
ALTER TABLE presence ADD COLUMN say_at INTEGER;
ALTER TABLE presence ADD COLUMN coop TEXT;

-- 한 사람에게 보내는 소식(인연 요청·동행 요청·수락·거절·선물). 받으면 지운다
CREATE TABLE IF NOT EXISTS social_msgs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  to_pid      INTEGER NOT NULL,
  from_pid    INTEGER NOT NULL,
  from_tag    TEXT NOT NULL,
  from_name   TEXT,
  kind        TEXT NOT NULL,
  v           TEXT,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_social_to ON social_msgs(to_pid, id);
CREATE INDEX IF NOT EXISTS idx_social_from ON social_msgs(from_pid, at);

-- 인연(서로 맺은 사이). a < b 로 한 줄만
CREATE TABLE IF NOT EXISTS bonds (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  a           INTEGER NOT NULL,
  b           INTEGER NOT NULL,
  since       INTEGER NOT NULL,
  walk_s      INTEGER NOT NULL DEFAULT 0,  -- 함께 걸은 시간(초)
  learns      INTEGER NOT NULL DEFAULT 0,  -- 함께 공부한 가르침 수
  meditates   INTEGER NOT NULL DEFAULT 0,  -- 함께 앉아 숨 고른 횟수
  helps       INTEGER NOT NULL DEFAULT 0,  -- 공동 지혜의 문 등 서로 도운 횟수
  gifts_ab    INTEGER NOT NULL DEFAULT 0,  -- a → b 선물
  gifts_ba    INTEGER NOT NULL DEFAULT 0,
  last_at     INTEGER NOT NULL,
  UNIQUE (a, b)
);
CREATE INDEX IF NOT EXISTS idx_bonds_b ON bonds(b);
-- 함께 공부한 가르침 목록(인연의 나무 꽃)
CREATE TABLE IF NOT EXISTS bond_learns (
  bond_id     INTEGER NOT NULL,
  tid         TEXT NOT NULL,
  at          INTEGER NOT NULL,
  PRIMARY KEY (bond_id, tid)
);

-- 차단: 서로 보이지 않고 소식도 가지 않는다
CREATE TABLE IF NOT EXISTS blocks (
  pid         INTEGER NOT NULL,
  blocked     INTEGER NOT NULL,
  name        TEXT,
  at          INTEGER NOT NULL,
  PRIMARY KEY (pid, blocked)
);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON blocks(blocked);

-- 나만의 정원: 놓은 것들(JSON) · 받은 선물
CREATE TABLE IF NOT EXISTS gardens (
  pid         INTEGER PRIMARY KEY,
  items       TEXT NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS garden_gifts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  to_pid      INTEGER NOT NULL,
  from_pid    INTEGER NOT NULL,
  from_name   TEXT,
  kind        TEXT NOT NULL,
  at          INTEGER NOT NULL,
  claimed     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_gifts_to ON garden_gifts(to_pid, claimed);

-- 기록 경주(혼자 달리기): 서버 시각으로 잰 기록, 한국 시각 주(월요일 시작)마다 순위
CREATE TABLE IF NOT EXISTS records (
  id          TEXT PRIMARY KEY,
  player_id   INTEGER NOT NULL,
  world       INTEGER NOT NULL,
  week        TEXT NOT NULL,
  start_at    INTEGER NOT NULL,
  ms          INTEGER,
  name        TEXT,
  flags       INTEGER NOT NULL DEFAULT 0,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_records_board ON records(world, week, ms);
CREATE INDEX IF NOT EXISTS idx_records_player ON records(player_id, at);

-- 공동 경주대회: 정해진 시간에 열리는 경기방(방장 없이 정해진 시각에 함께 출발)
ALTER TABLE races ADD COLUMN tour TEXT;
ALTER TABLE races ADD COLUMN plan_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_races_tour ON races(tour, state);

-- 공동 지혜의 문 기록
CREATE TABLE IF NOT EXISTS coop_log (
  id          TEXT PRIMARY KEY,
  player_id   INTEGER NOT NULL,
  seed        TEXT NOT NULL,
  field       TEXT NOT NULL,
  qid         TEXT NOT NULL,
  mates       INTEGER NOT NULL,
  credit      INTEGER NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coop_player ON coop_log(player_id, at);
