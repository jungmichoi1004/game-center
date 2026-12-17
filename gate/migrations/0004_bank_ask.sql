-- v29 4단계: 전문 문제 은행 검수 · 크레딧 쓰기 · 친구에게 묻기
-- 문제 풀이 시간(평균 풀이 시간 통계용, ms)
ALTER TABLE quiz_log ADD COLUMN ms INTEGER;
-- 관리자 페이지에서 정한 검수 상태(파일의 status 보다 앞선다). 한 문제 = 한 줄, 바꿀 때마다 덮어쓰고 기록은 review_log 에
CREATE TABLE IF NOT EXISTS content_review (
  qid         TEXT PRIMARY KEY,
  status      TEXT NOT NULL,               -- ai_draft / needs_fix / expert_reviewed / retired
  version     INTEGER,                     -- 검수한 문제 버전
  reviewer    TEXT,
  note        TEXT,
  at          INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS review_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  qid         TEXT NOT NULL,
  status      TEXT NOT NULL,
  version     INTEGER,
  reviewer    TEXT,
  note        TEXT,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_review_log_qid ON review_log(qid, at);
-- 운영자가 바꿀 수 있는 값(친구에게 묻기 시간 등)
CREATE TABLE IF NOT EXISTS settings (
  k           TEXT PRIMARY KEY,
  v           TEXT NOT NULL
);
-- 친구에게 묻기: 공유 열쇠 원문은 링크에만, 여기에는 sha256 만
CREATE TABLE IF NOT EXISTS asks (
  key_hash    TEXT PRIMARY KEY,
  player_id   INTEGER NOT NULL,
  qid         TEXT NOT NULL,
  qver        INTEGER NOT NULL,
  ord         TEXT NOT NULL,               -- 보기 순서(게임 화면과 같은 차례로 친구에게 보임) JSON
  nick        TEXT,                        -- 친구에게 보일 이름(회원 별명 또는 '수행자')
  world       INTEGER NOT NULL,
  mode        TEXT NOT NULL,               -- free(자유 여행) / race(지혜 경주)
  created_at  INTEGER NOT NULL,            -- 서버 시각(경과 시간은 늘 이것으로 잼)
  deadline    INTEGER NOT NULL,            -- 이 시각 뒤에는 답을 받지 않음
  closed_at   INTEGER,                     -- 수행자가 문제를 풀었거나 그만둔 시각
  solved      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_asks_player ON asks(player_id, created_at);
CREATE TABLE IF NOT EXISTS ask_answers (
  key_hash    TEXT NOT NULL,
  voter_hash  TEXT NOT NULL,               -- 친구 기기의 임시 번호 sha256 (이름·연락처는 받지 않음)
  pick        TEXT NOT NULL,               -- "2" / "0,3"(복수) / "2,0,1,3"(순서)
  at          INTEGER NOT NULL,
  PRIMARY KEY (key_hash, voter_hash)
);
