-- Pins: a member's own marker on a task or Project Task, kept at the top of
-- their Tasks list. Personal (only they see their pins), like categories.
CREATE TABLE IF NOT EXISTS task_pins (
    user_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_id         UUID        REFERENCES society_tasks(id) ON DELETE CASCADE,
    project_task_id UUID        REFERENCES project_tasks(id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((task_id IS NULL) <> (project_task_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_task_pins_task ON task_pins (user_id, task_id) WHERE task_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_task_pins_ptask ON task_pins (user_id, project_task_id) WHERE project_task_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_task_pins_task ON task_pins (task_id);
CREATE INDEX IF NOT EXISTS idx_task_pins_ptask ON task_pins (project_task_id);
