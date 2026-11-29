-- Project task dependencies: a lag (or, negative, a lead) in working days, and
-- finish-to-finish (a task can't finish before another has).
ALTER TABLE project_task_deps ADD COLUMN IF NOT EXISTS lag_days INT NOT NULL DEFAULT 0;
ALTER TABLE project_task_deps DROP CONSTRAINT IF EXISTS project_task_deps_lag_check;
ALTER TABLE project_task_deps ADD CONSTRAINT project_task_deps_lag_check CHECK (lag_days BETWEEN -365 AND 365);
ALTER TABLE project_task_deps DROP CONSTRAINT IF EXISTS project_task_deps_kind_check;
ALTER TABLE project_task_deps ADD CONSTRAINT project_task_deps_kind_check CHECK (kind IN ('finish', 'start', 'finish_finish'));
