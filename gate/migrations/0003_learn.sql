-- v28 인연의 가르침: 함께 걷는 사람의 가르침 상태 · 배움 기록
ALTER TABLE presence ADD COLUMN learn TEXT;            -- T01:i(초대) / T01:l3(셋째 마디) / T01:q:2(물음에 고른 답) / T01:d(마침)
CREATE TABLE IF NOT EXISTS learn_log (
  id          TEXT PRIMARY KEY,            -- 기기가 만든 id(같은 배움이 두 번 들어오지 않게)
  player_id   INTEGER NOT NULL,
  tid         TEXT NOT NULL,               -- 가르침 번호(content/teachings.json)
  at          INTEGER NOT NULL,
  with_n      INTEGER NOT NULL,            -- 함께 들은 길벗 수(이름은 적지 않음)
  ok          INTEGER NOT NULL,            -- 함께 푸는 물음을 맞혔는가(학습 참여 기록과 문제 풀이 기록은 따로)
  credit      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_learn_player ON learn_log(player_id, at);
