-- 원브레인월드 회원 연동 (2026-12-13)
--  users.external_id = 'world:<sub>' (sub = 월드가 만든 HMAC 값 "w"+32자, 회원 번호 원본 아님), provider = 'world'
--  월드 「회원 상태 확인」 결과를 저장: withdrawn → 바로 순위에서 숨김(hidden_at), purge_after 지나면 기록 삭제

ALTER TABLE users ADD COLUMN world_status TEXT;          -- active | suspended | withdrawn | unknown (월드 회원만)
ALTER TABLE users ADD COLUMN hidden_at INTEGER;          -- 탈퇴 확인 시각(ms). 값이 있으면 순위·로그인에서 제외
ALTER TABLE users ADD COLUMN purge_after INTEGER;        -- 이 시각(ms)이 지나면 기록 삭제 (탈퇴일 + 30일)
ALTER TABLE users ADD COLUMN status_checked_at INTEGER;  -- 마지막 상태 확인 시각(ms)
CREATE INDEX IF NOT EXISTS idx_users_hidden ON users(hidden_at);
CREATE INDEX IF NOT EXISTS idx_users_purge ON users(purge_after);

-- 월드 지갑 지급 보관함: 같은 ref 는 한 번만, 결과를 모르면 같은 ref 로 다시 보냄
CREATE TABLE IF NOT EXISTS world_grants (
  ref TEXT PRIMARY KEY,                 -- 월드로 보내는 ref (mission:<sub>:<날짜>:<미션> 등)
  local_ref TEXT NOT NULL,              -- credit_ledger.ref
  user_id INTEGER NOT NULL,
  sub TEXT NOT NULL,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | done | failed
  granted INTEGER,
  limited INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_world_grants_status ON world_grants(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_world_grants_user ON world_grants(user_id);

-- 요청이 올 때 돌리는 정리 작업의 마지막 실행 시각 (Pages 에는 정기 실행이 없음)
CREATE TABLE IF NOT EXISTS world_jobs (
  name TEXT PRIMARY KEY,
  last_run INTEGER NOT NULL
);
