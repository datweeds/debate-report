// Project task reminders, by push and (to a verified address) email. Server-only.
//
// For each open task without sub-tasks that has someone on it, each person on it
// is reminded once per due date (the due date, or failing that the end date):
//   'soon'       due today or within 2 days
//   'overdue'    1 to 6 days late
//   'late_week'  7 to 14 days late
// The Project Manager gets one summary of tasks newly overdue ('pm_overdue'),
// with nobody on them or not. Nothing older than 14 days late, so switching this
// on doesn't flood anyone. Everyone gets one push per Society and one email per
// pass, not one per task. Sent between 08:00 and 20:00 UK time; run hourly.
// Private Societies and sealed projects: no task or project names, as with pushes.
//
// Site setting 'task_reminders' (default on). Push: the 'reminders' kind, and
// muted Societies, as for other notices. Email: push_prefs.email_reminders.
import pool from './db';
import { pushToUsers } from './push';
import { sendMemberNotice, PRODUCT_URL } from './postmark';
import { openText } from './societyCrypto';

type Kind = 'soon' | 'overdue' | 'late_week' | 'pm_overdue';
type Item = {
  task_id: string; task: string; project_id: string; project: string; sid: number; society: string;
  shown: boolean; due: string; late: number; kind: Kind; user_id: string;
};

const London = (d = new Date()) => ({
  day: d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }),
  hour: Number(d.toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false })),
});
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
function when(i: Item): string {
  if (i.late > 0) return `${i.late} day${i.late === 1 ? '' : 's'} overdue (due ${fmt(i.due)})`;
  return i.late === 0 ? 'due today' : i.late === -1 ? 'due tomorrow' : `due ${fmt(i.due)}`;
}

const TASKS = `
  SELECT t.id AS task_id, t.name AS task, p.id AS project_id, p.name AS project, c.id AS sid, c.name AS society,
         (c.visibility = 'public' AND p.protection IS DISTINCT FROM 'sealed') AS shown, p.manager_id,
         to_char(COALESCE(t.due_date, t.end_date), 'YYYY-MM-DD') AS due,
         ($1::date - COALESCE(t.due_date, t.end_date)) AS late
  FROM project_tasks t
  JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL AND p.status = 'active'
  JOIN customers c ON c.id = p.customer_id AND c.status IS DISTINCT FROM 'closed' AND c.suspended_at IS NULL
  WHERE t.status NOT IN ('complete', 'cancelled') AND COALESCE(t.due_date, t.end_date) BETWEEN $1::date - 14 AND $1::date + 2
    AND NOT EXISTS (SELECT 1 FROM project_tasks k WHERE k.parent_id = t.id)`;
// Still in the Society
const MEMBER = `(EXISTS (SELECT 1 FROM customer_members m WHERE m.customer_id = x.sid AND m.user_id::text = x.uid)
   OR EXISTS (SELECT 1 FROM customer_roles r WHERE r.tenant_id = x.sid AND r.user_id::text = x.uid AND r.role = 'customer_admin'))`;

/** Find what's due, claim it (so it's sent once), and send it. Returns how many were claimed. */
export async function taskReminderPass(now = new Date(), opts: { force?: boolean } = {}): Promise<number> {
  const { getSetting } = await import('./siteSettings');
  if (!(await getSetting<boolean>('task_reminders', true))) return 0;
  const { day, hour } = London(now);
  if (!opts.force && (hour < 8 || hour >= 20)) return 0;

  const { rows: found } = await pool.query(
    `WITH x AS (
       SELECT tk.*, a.user_id::text AS uid,
              CASE WHEN tk.late <= 0 THEN 'soon' WHEN tk.late < 7 THEN 'overdue' ELSE 'late_week' END AS kind
       FROM (${TASKS}) tk JOIN project_task_assignees a ON a.task_id = tk.task_id
       UNION ALL
       SELECT tk.*, tk.manager_id::text, 'pm_overdue' FROM (${TASKS}) tk WHERE tk.late > 0 AND tk.manager_id IS NOT NULL
     )
     SELECT * FROM x WHERE ${MEMBER}`, [day]);
  // Claim each one; a second pass (or a second server) finds them taken
  const items: Item[] = [];
  for (const r of found) {
    const { rowCount } = await pool.query(
      `INSERT INTO project_task_reminders (task_id, user_id, kind, due) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [r.task_id, r.uid, r.kind, r.due]);
    if (rowCount) items.push({ ...r, user_id: r.uid, late: Number(r.late) });
  }
  if (!items.length) return 0;
  for (const i of items) {
    if (i.shown) { i.task = await openText(i.sid, i.task); i.project = await openText(i.sid, i.project); }
  }
  const byUser = new Map<string, Item[]>();
  for (const i of items) byUser.set(i.user_id, [...(byUser.get(i.user_id) ?? []), i]);
  for (const [uid, list] of byUser) await remind(uid, list).catch(err => console.error('[reminders]', err));
  return items.length;
}

async function remind(uid: string, list: Item[]) {
  // A task can be both theirs and in a project they manage: say it once
  const seen = new Set<string>();
  const mine = list.filter(i => i.kind !== 'pm_overdue' && !seen.has(i.task_id) && seen.add(i.task_id));
  const managed = list.filter(i => i.kind === 'pm_overdue' && !seen.has(i.task_id));
  const late = mine.filter(i => i.late > 0).length, soon = mine.length - late;
  const words = [soon && `${soon} due soon`, late && `${late} overdue`].filter(Boolean).join(', ');

  // Push: one per Society
  const bySociety = new Map<number, Item[]>();
  for (const i of [...mine, ...managed]) bySociety.set(i.sid, [...(bySociety.get(i.sid) ?? []), i]);
  for (const [sid, xs] of bySociety) {
    const one = xs.length === 1 ? xs[0] : null;
    const projects = new Set(xs.map(x => x.project_id));
    const pm = xs.every(x => x.kind === 'pm_overdue');
    await pushToUsers([uid], {
      title: pm ? `Overdue in your project${projects.size === 1 ? '' : 's'} in ${xs[0].society}` : `Your project tasks in ${xs[0].society}`,
      body: one && one.shown ? `“${one.task.slice(0, 100)}” is ${when(one)}.`
        : pm ? `${xs.length} task${xs.length === 1 ? ' is' : 's are'} overdue. Open new.vote to see ${xs.length === 1 ? 'it' : 'them'}.`
        : `${xs.length} task${xs.length === 1 ? ' needs' : 's need'} attention. Open new.vote to see ${xs.length === 1 ? 'it' : 'them'}.`,
      url: projects.size === 1 ? `/society/${sid}/projects/${xs[0].project_id}` : '/my-stuff',
      tag: `${sid}:reminders`,
    }, { kind: 'reminders', societyId: sid });
  }

  // Email: one, to a verified address, unless switched off; muted Societies left out
  const { rows: [u] } = await pool.query(
    `SELECT u.email, COALESCE(p.email_reminders, true) AS on, COALESCE(p.muted_societies, '{}') AS muted
     FROM users u LEFT JOIN push_prefs p ON p.user_id = u.id
     WHERE u.id::text = $1 AND u.email IS NOT NULL AND u.email_verified_at IS NOT NULL`, [uid]);
  if (!u?.on) return;
  const muted = new Set<number>((u.muted as number[]).map(Number));
  const keep = (xs: Item[]) => xs.filter(i => !muted.has(i.sid));
  const m = keep(mine), g = keep(managed);
  if (!m.length && !g.length) return;
  const lines = (xs: Item[]) => {
    const out: string[] = [];
    const bySid = new Map<number, Item[]>();
    for (const i of xs) bySid.set(i.sid, [...(bySid.get(i.sid) ?? []), i]);
    for (const [sid, ys] of bySid) {
      out.push(`${ys[0].society}:`);
      const hidden = ys.filter(y => !y.shown);
      for (const y of ys.filter(y => y.shown)) out.push(`  • ${y.task} (${y.project}): ${when(y)}\n    ${PRODUCT_URL}/society/${sid}/projects/${y.project_id}`);
      if (hidden.length) out.push(`  • ${hidden.length} task${hidden.length === 1 ? '' : 's'} in a private Society or sealed project (names aren’t emailed): ${PRODUCT_URL}/my-stuff`);
    }
    return out.join('\n');
  };
  const parts = [
    m.length ? `Your project tasks that need attention:\n\n${lines(m)}` : '',
    g.length ? `Overdue in projects you manage:\n\n${lines(g)}` : '',
  ].filter(Boolean);
  await sendMemberNotice({
    to: u.email,
    subject: m.length ? `Your project tasks: ${words || 'reminder'}` : `Overdue in your project${new Set(g.map(i => i.project_id)).size === 1 ? '' : 's'}`,
    text: `${parts.join('\n\n')}\n\nTo stop these emails, switch off “Email me reminders” in Profile → Notifications: ${PRODUCT_URL}/profile#notifications`,
  });
}
