-- 도반 모임 코드 맞히기 막기: 사람마다 10분에 10번까지 들어가기 시도(한 시간 지난 줄은 지움)
CREATE TABLE IF NOT EXISTS doban_tries (
  pid INTEGER NOT NULL,
  at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_doban_tries_pid ON doban_tries(pid, at);
