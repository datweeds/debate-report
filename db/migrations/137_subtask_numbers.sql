-- Sub-task reference numbers: each sub-task gets the next number in its task
-- (T-0011.1, T-0011.2, …), kept for good: reordering doesn't change it and a
-- deleted sub-task's number isn't given out again, so it can be referred to in
-- the task's description. The task keeps the last number given out.
ALTER TABLE society_tasks ADD COLUMN IF NOT EXISTS subtask_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE task_subtasks ADD COLUMN IF NOT EXISTS number INTEGER;
UPDATE task_subtasks s SET number = n.rn
FROM (SELECT id, row_number() OVER (PARTITION BY task_id ORDER BY sort_order, created_at) AS rn FROM task_subtasks) n
WHERE n.id = s.id AND s.number IS NULL;
UPDATE society_tasks t SET subtask_seq = m.mx
FROM (SELECT task_id, max(number) AS mx FROM task_subtasks GROUP BY task_id) m
WHERE m.task_id = t.id AND t.subtask_seq < m.mx;
ALTER TABLE task_subtasks ALTER COLUMN number SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_task_subtasks_number ON task_subtasks (task_id, number);
