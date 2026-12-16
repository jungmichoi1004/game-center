-- This table is empty between batches. A failed snapshot check rolls back the entire D1 batch.
CREATE TABLE IF NOT EXISTS training_commit_guard (
  ok INTEGER NOT NULL CONSTRAINT fresh_training_snapshot CHECK (ok = 1)
);
CREATE INDEX IF NOT EXISTS idx_ledger_owner_day ON credit_ledger(user_id,day,reason);
