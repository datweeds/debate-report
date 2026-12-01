-- Archived discussions: finished, read-only, moved out of the main list into a searchable Archive.
ALTER TABLE discussion_threads ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE discussion_threads ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_discussion_threads_archived ON discussion_threads (customer_id, archived_at DESC)
  WHERE archived_at IS NOT NULL AND deleted_at IS NULL;
