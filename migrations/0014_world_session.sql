-- Only opaque World session tags. Legacy rows must re-enter in member-only mode.
ALTER TABLE user_tokens ADD COLUMN world_session TEXT;
