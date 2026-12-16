-- Only a provider-signed SSO pair can be offered. A device login is not a match.
ALTER TABLE user_tokens ADD COLUMN training_pair TEXT;
ALTER TABLE user_tokens ADD COLUMN training_until INTEGER;
CREATE TABLE training_links (
  neuro_ext TEXT PRIMARY KEY NOT NULL,
  former_id INTEGER NOT NULL UNIQUE,
  world_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  pair TEXT NOT NULL UNIQUE,
  merged_at INTEGER NOT NULL
);
CREATE TABLE training_offers (
  neuro_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pair TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  nonce TEXT NOT NULL UNIQUE
);
-- One row per record. Session payloads stay in place, only their owner changes.
CREATE TABLE training_link_backup (
  world_id INTEGER NOT NULL REFERENCES training_links(world_id) ON DELETE CASCADE,
  source_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  snapshot TEXT NOT NULL
);
CREATE INDEX training_link_backup_owner ON training_link_backup(world_id);
-- A stale sign-in racing the merge must not resurrect the source profile.
CREATE TRIGGER training_no_recreate BEFORE INSERT ON users
WHEN EXISTS (SELECT 1 FROM training_links WHERE neuro_ext=NEW.external_id)
BEGIN SELECT RAISE(ABORT,'already_linked'); END;
CREATE TRIGGER training_no_upgrade BEFORE UPDATE OF external_id ON users
WHEN EXISTS (SELECT 1 FROM training_links WHERE neuro_ext=NEW.external_id)
BEGIN SELECT RAISE(ABORT,'already_linked'); END;

-- Old devices must re-enter instead of silently starting another guest profile.
-- These hashes never authorize access to the destination.
CREATE TABLE training_reentry (
  token_hash TEXT PRIMARY KEY NOT NULL,
  world_id INTEGER NOT NULL REFERENCES training_links(world_id) ON DELETE CASCADE
);
CREATE INDEX training_reentry_owner ON training_reentry(world_id);
