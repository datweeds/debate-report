-- Sub-tasks: a task can be broken into steps, each with its own title, status
-- and due date. Everything else (who can see it, who it's given to, priority,
-- categories) follows the task. While a task has sub-tasks its own status is
-- worked out from theirs (complete only when they all are). The title is
-- encrypted with the Society's key, like the task's. No customer_id: a sub-task
-- belongs to the Society through its task, so exports and scans follow the
-- task's own privacy.
CREATE TABLE IF NOT EXISTS task_subtasks (
    id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id      UUID        NOT NULL REFERENCES society_tasks(id) ON DELETE CASCADE,
    sort_order   INTEGER     NOT NULL DEFAULT 0,
    name         TEXT        NOT NULL,
    status       TEXT        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'paused', 'complete', 'cancelled')),
    due_date     DATE,
    created_by   UUID        REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_task ON task_subtasks (task_id, sort_order);
