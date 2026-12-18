-- v24 함께 걷기: 지금 숲길에 있는 수행자 위치(몇 초마다 덮어씀). 1분 넘게 소식 없는 줄은 지운다.
CREATE TABLE IF NOT EXISTS presence (
  player_id  INTEGER PRIMARY KEY,
  tag        TEXT NOT NULL,              -- 다른 사람에게 보이는 임시 번호(수행자 번호 대신)
  room       TEXT NOT NULL,              -- 세계(지금은 w1)
  d          REAL NOT NULL,              -- 길 위 거리(m)
  x          REAL NOT NULL,              -- 길 가운데에서 옆으로(m)
  stage      INTEGER NOT NULL,
  clip       TEXT NOT NULL,              -- walk / hapjang / sit
  moving     INTEGER NOT NULL,
  char_id    TEXT NOT NULL,
  name       TEXT,                       -- 회원 별명(손님이면 NULL → '길벗')
  bow_at     INTEGER NOT NULL DEFAULT 0, -- 마지막 합장 시각
  at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS presence_room_at ON presence (room, at);
