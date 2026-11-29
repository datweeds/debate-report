-- Project task reminders (due soon, overdue, a week overdue; and the Project
-- Manager's overdue summary), each sent once per person, task and due date.
CREATE TABLE IF NOT EXISTS project_task_reminders (
    task_id   UUID        NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
    user_id   UUID        NOT NULL,
    kind      TEXT        NOT NULL CHECK (kind IN ('soon', 'overdue', 'late_week', 'pm_overdue')),
    due       DATE        NOT NULL,
    sent_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (task_id, user_id, kind, due)
);
CREATE INDEX IF NOT EXISTS idx_project_task_reminders_user ON project_task_reminders (user_id);

-- Emailed reminders can be switched off (push ones by the 'reminders' kind)
ALTER TABLE push_prefs ADD COLUMN IF NOT EXISTS email_reminders BOOLEAN NOT NULL DEFAULT true;

-- A project's baseline: its tasks' dates when the plan was agreed, to compare against
CREATE TABLE IF NOT EXISTS project_baselines (
    project_id UUID        PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    saved_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    saved_by   UUID,
    end_date   DATE,                 -- the project's last task end then
    tasks      JSONB       NOT NULL  -- { taskId: { s, e, d } } ('YYYY-MM-DD' or null)
);
