-- Project planning: effort estimates, milestones, and the project's team
-- (roles, hours a week, time away) for the AI Project Planner and the workload view.
ALTER TABLE project_tasks ADD COLUMN IF NOT EXISTS effort_hours NUMERIC(6,1) CHECK (effort_hours IS NULL OR effort_hours >= 0);
ALTER TABLE project_tasks ADD COLUMN IF NOT EXISTS is_milestone BOOLEAN NOT NULL DEFAULT false;
-- JSON list [{ key, userId|null, role, hoursPerWeek, away: [{from, to}] }], stored like the
-- project's other text (encrypted in a private Society)
ALTER TABLE projects ADD COLUMN IF NOT EXISTS team TEXT;
