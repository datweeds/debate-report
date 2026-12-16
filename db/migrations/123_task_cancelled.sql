-- Tasks and Project tasks can be Cancelled: closed without being done. They are
-- never overdue, get no reminders and leave progress counts. Replace each status
-- check (whatever it was named) with one that allows it.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
            WHERE contype = 'c' AND conrelid::regclass::text IN ('society_tasks', 'project_tasks', 'project_status_reports')
              AND pg_get_constraintdef(oid) LIKE '%in_progress%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
END $$;
ALTER TABLE society_tasks ADD CONSTRAINT society_tasks_status_check
  CHECK (status IN ('new', 'in_progress', 'paused', 'complete', 'cancelled'));
ALTER TABLE project_tasks ADD CONSTRAINT project_tasks_status_check
  CHECK (status IN ('new', 'in_progress', 'paused', 'complete', 'cancelled'));
ALTER TABLE project_status_reports ADD CONSTRAINT project_status_reports_status_check
  CHECK (status IN ('new', 'in_progress', 'paused', 'complete', 'cancelled'));
