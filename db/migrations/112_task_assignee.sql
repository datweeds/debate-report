-- Tasks can be given to another member of the Society; by default, the person who wrote it.
ALTER TABLE society_tasks ADD COLUMN IF NOT EXISTS assignee_id UUID REFERENCES users(id) ON DELETE SET NULL;
UPDATE society_tasks SET assignee_id = owner_id WHERE assignee_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_society_tasks_assignee ON society_tasks (customer_id, assignee_id) WHERE deleted_at IS NULL;
