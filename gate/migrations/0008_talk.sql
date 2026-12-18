-- v35 가까이 대화: 말 걸기 요청·허락 · 신고
-- 이야기 중인 두 사람(a < b). state = ask(asker 가 청함) | on(대화 열림)
CREATE TABLE IF NOT EXISTS talks (
  a           INTEGER NOT NULL,
  b           INTEGER NOT NULL,
  asker       INTEGER NOT NULL,
  state       TEXT NOT NULL,
  at          INTEGER NOT NULL,
  last_at     INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);
-- 사람 신고(문제 신고 reports 와 따로): 누가 누구를, 어떤 말 때문에(관리자가 살펴봄)
CREATE TABLE IF NOT EXISTS talk_reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  pid         INTEGER NOT NULL,
  other       INTEGER NOT NULL,
  text        TEXT,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_talk_reports_other ON talk_reports(other, at);
