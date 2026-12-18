-- v38 길 나누기: 한 세계에 사람이 많으면 길(방)을 여러 개로 나눈다. 한 길에 40명(+인연·도반 자리 10).
--  presence.lane = 지금 걷는 길 번호(1부터, 숨은 세계·경주는 0)
ALTER TABLE presence ADD COLUMN lane INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS presence_room_lane ON presence (room, lane, at);
-- 도반 모임: 2~6명이 늘 같은 길로 함께 들어간다. code = 5자(헷갈리는 글자 뺀 대문자·숫자)
CREATE TABLE IF NOT EXISTS dobans (
  code    TEXT PRIMARY KEY,
  leader  INTEGER NOT NULL,
  at      INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS doban_members (
  pid     INTEGER PRIMARY KEY,         -- 한 사람은 한 모임에만
  code    TEXT NOT NULL,
  at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doban_members_code ON doban_members (code);
