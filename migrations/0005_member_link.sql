-- 뉴로메트릭 멤버십 앱 회원 연결: one member can be signed in on several devices.
-- users.external_id = 'neuro:<sub>' (sub = app-side HMAC of the member id — never the raw id).
CREATE TABLE IF NOT EXISTS user_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_user_tokens_user ON user_tokens(user_id, created_at);

-- one-time use of app tickets (sha256 of the ticket; rows older than their expiry are pruned)
CREATE TABLE IF NOT EXISTS used_tickets (
  hash TEXT PRIMARY KEY,
  exp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_used_tickets_exp ON used_tickets(exp);
