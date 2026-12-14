// Moving a project, with all its tasks, reports, groups and RAID items, to
// another Society. People keep their task allocations (and the Project Manager
// keeps the role) only if they belong to the new Society; everyone else's are
// removed, and the Society Admin is told who before and after the move.
import type { PoolClient } from 'pg';
import { recryptRow } from './societyRekey';

type Q = Pick<PoolClient, 'query'>;

// Members of a Society, as task allocation counts them (lib/projects isSocietyMember)
const IN_SOCIETY = `(SELECT user_id FROM customer_members WHERE customer_id = $2
                     UNION SELECT user_id FROM customer_roles WHERE tenant_id = $2 AND role = 'customer_admin')`;

export type MoveImpact = {
  removed: { id: string; handle: string | null; name: string | null; tasks: number }[];  // allocations that end
  manager: { id: string; handle: string | null; name: string | null } | null;          // PM who loses the role
  documentLinks: number;   // tasks pointing at a document that stays behind
};

/** Who and what loses out if the project moves to `target` (nothing is changed). */
export async function projectMoveImpact(q: Q, projectId: string, target: number): Promise<MoveImpact> {
  const { rows: removed } = await q.query(
    `SELECT u.id::text AS id, u.user_handle AS handle, u.user_full_name AS name, count(*)::int AS tasks
       FROM project_task_assignees a JOIN project_tasks t ON t.id = a.task_id JOIN users u ON u.id = a.user_id
      WHERE t.project_id = $1 AND a.user_id::text NOT IN ${IN_SOCIETY}
      GROUP BY u.id ORDER BY u.user_handle`, [projectId, target]);
  const { rows: [manager] } = await q.query(
    `SELECT u.id::text AS id, u.user_handle AS handle, u.user_full_name AS name
       FROM projects p JOIN users u ON u.id = p.manager_id
      WHERE p.id = $1 AND p.manager_id::text NOT IN ${IN_SOCIETY}`, [projectId, target]);
  const { rows: [d] } = await q.query(
    `SELECT count(*)::int AS n FROM project_tasks t JOIN documents d ON d.id = t.document_id
      WHERE t.project_id = $1 AND d.customer_id <> $2`, [projectId, target]);
  return { removed, manager: manager ?? null, documentLinks: d.n };
}

/** Move the project (inside the caller's transaction). Returns what was removed. */
export async function moveProject(client: PoolClient, projectId: string, target: number): Promise<MoveImpact> {
  const { rows: [p] } = await client.query('SELECT customer_id FROM projects WHERE id = $1 FOR UPDATE', [projectId]);
  const from: number = p.customer_id;
  const impact = await projectMoveImpact(client, projectId, target);

  await client.query(
    `UPDATE projects SET customer_id = $2, updated_at = now(),
            manager_id = CASE WHEN manager_id::text IN ${IN_SOCIETY} THEN manager_id END
      WHERE id = $1`, [projectId, target]);
  await client.query(
    `DELETE FROM project_task_assignees a USING project_tasks t
      WHERE t.id = a.task_id AND t.project_id = $1 AND a.user_id::text NOT IN ${IN_SOCIETY}`, [projectId, target]);
  // A task's document stays in the old Society: the link goes
  await client.query(
    `UPDATE project_tasks t SET document_id = NULL FROM documents d
      WHERE d.id = t.document_id AND t.project_id = $1 AND d.customer_id <> $2`, [projectId, target]);
  // Members' own categories and personal tasks belong to the old Society
  await client.query(
    `DELETE FROM task_category_links l USING project_tasks t
      WHERE t.id = l.project_task_id AND t.project_id = $1`, [projectId]);
  await client.query(
    `DELETE FROM task_pins x USING project_tasks t
      WHERE t.id = x.project_task_id AND t.project_id = $1`, [projectId]);
  await client.query(
    `UPDATE society_tasks s SET converted_to = NULL FROM project_tasks t
      WHERE t.id = s.converted_to AND t.project_id = $1 AND s.customer_id <> $2`, [projectId, target]);
  // Alerts about the project's text go with it
  await client.query(
    `UPDATE content_alerts SET customer_id = $2
      WHERE customer_id = $3 AND content_id::text IN (
        SELECT $1::text UNION SELECT id::text FROM project_tasks WHERE project_id = $1::uuid
        UNION SELECT r.id::text FROM project_status_reports r JOIN project_tasks t ON t.id = r.task_id WHERE t.project_id = $1::uuid
        UNION SELECT id::text FROM project_raid WHERE project_id = $1::uuid)`, [projectId, target, from]);

  // Re-encrypt every piece of text for the new Society (its key, or plain if it is public)
  if (from !== target) {
    await recryptRow(client, 'projects', projectId, ['name', 'description'], from, target);
    const { rows: tasks } = await client.query('SELECT id FROM project_tasks WHERE project_id = $1', [projectId]);
    for (const t of tasks) await recryptRow(client, 'project_tasks', t.id, ['name', 'description', 'comments'], from, target);
    const { rows: reports } = await client.query(
      'SELECT r.id FROM project_status_reports r JOIN project_tasks t ON t.id = r.task_id WHERE t.project_id = $1', [projectId]);
    for (const r of reports) await recryptRow(client, 'project_status_reports', r.id, ['body'], from, target);
    const { rows: raid } = await client.query('SELECT id FROM project_raid WHERE project_id = $1', [projectId]);
    for (const r of raid) await recryptRow(client, 'project_raid', r.id, ['name', 'description'], from, target);
    const { rows: alerts } = await client.query(
      `SELECT id FROM content_alerts WHERE customer_id = $2 AND content_id::text IN (
         SELECT $1::text UNION SELECT id::text FROM project_tasks WHERE project_id = $1::uuid
         UNION SELECT r.id::text FROM project_status_reports r JOIN project_tasks t ON t.id = r.task_id WHERE t.project_id = $1::uuid
         UNION SELECT id::text FROM project_raid WHERE project_id = $1::uuid)`, [projectId, target]);
    for (const a of alerts) await recryptRow(client, 'content_alerts', a.id, ['flagged_text', 'original_content', 'appeal_body'], from, target);
  }
  return impact;
}
