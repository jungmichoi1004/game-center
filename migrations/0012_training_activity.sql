ALTER TABLE sessions ADD COLUMN active_ms INTEGER;
ALTER TABLE memory_sessions ADD COLUMN active_ms INTEGER;
ALTER TABLE stroop_sessions ADD COLUMN active_ms INTEGER;
ALTER TABLE hidden_sessions ADD COLUMN active_ms INTEGER;
ALTER TABLE bubble_sessions ADD COLUMN active_ms INTEGER;
ALTER TABLE credit_ledger ADD COLUMN training TEXT;
