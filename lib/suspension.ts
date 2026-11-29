// Suspending a Society (the new.vote team's backstop when a Society doesn't deal
// with reports, or breaks the Terms), and restoring it. Server-only.
import pool from './db';
import { sendMemberNotice, PRODUCT_URL } from './postmark';

/** Who to tell about a Society: its contact email and its Society Admins' emails. */
export async function societyContacts(societyId: number): Promise<string[]> {
  const { rows } = await pool.query(
    `SELECT lower(contact_email) AS e FROM customers WHERE id = $1 AND contact_email IS NOT NULL AND contact_email <> ''
     UNION SELECT lower(u.email) FROM customer_roles r JOIN users u ON u.id::text = r.user_id
     WHERE r.tenant_id = $1 AND r.role = 'customer_admin' AND u.email IS NOT NULL AND u.user_status = 'active'`, [societyId]);
  return rows.map(r => r.e as string);
}

export async function suspendSociety(societyId: number, by: string, reason: string, hidden: boolean) {
  const { rows: [c] } = await pool.query(
    `UPDATE customers SET suspended_at = now(), suspended_reason = $2, suspended_by = $3, suspended_hidden = $4
     WHERE id = $1 RETURNING name, subdomain`, [societyId, reason, by, hidden]);
  if (!c) throw new Error('Not found');
  await pool.query(`INSERT INTO society_platform_actions (customer_id, action, reason, hidden, by_user) VALUES ($1, 'suspend', $2, $3, $4)`,
    [societyId, reason, hidden, by]);
  for (const to of await societyContacts(societyId)) {
    void sendMemberNotice({ to, subject: `Urgent: ${c.name} has been suspended on new.vote`,
      text: `${c.name} has been suspended by the new.vote team.\n\nReason: ${reason}\n\n` +
        `While it's suspended, nothing new can be added to it, it isn't listed${hidden ? ', and only its Society Admins can open it' : ''}.\n\n` +
        `Please contact us urgently to resolve this: ${PRODUCT_URL}/contact\n\nThe Society's alerts are at ${PRODUCT_URL}/dashboard/scanner` })
      .catch(err => console.error('[suspend] notice', err));
  }
  return c;
}

export async function restoreSociety(societyId: number, by: string, note: string) {
  const { rows: [c] } = await pool.query(
    `UPDATE customers SET suspended_at = NULL, suspended_reason = NULL, suspended_by = NULL, suspended_hidden = false
     WHERE id = $1 RETURNING name`, [societyId]);
  if (!c) throw new Error('Not found');
  await pool.query(`INSERT INTO society_platform_actions (customer_id, action, reason, by_user) VALUES ($1, 'restore', $2, $3)`, [societyId, note || null, by]);
  for (const to of await societyContacts(societyId)) {
    void sendMemberNotice({ to, subject: `${c.name} has been restored on new.vote`,
      text: `${c.name} is no longer suspended: members can take part again.${note ? `\n\n${note}` : ''}` })
      .catch(err => console.error('[restore] notice', err));
  }
}

// ── Alerts a Society hasn't dealt with ──────────────────────────────────────
// Off unless a Sys Admin switches it on (Admin → Societies), as it emails Society Admins.
// Remind after 2 days (1 if someone under 18 is involved); escalate after 7 (3).
export async function alertReminderPass() {
  const { getSetting } = await import('./siteSettings');
  if (!(await getSetting<boolean>('alert_reminders', false))) return;
  const { rows: remind } = await pool.query(
    `SELECT ca.customer_id AS sid, c.name, count(*)::int AS n, array_agg(ca.id) AS ids
     FROM content_alerts ca JOIN customers c ON c.id = ca.customer_id
     WHERE ca.status = 'pending' AND ca.report_route IS DISTINCT FROM 'platform' AND ca.reminded_at IS NULL
       AND ca.created_at < now() - CASE WHEN ca.involves_minor THEN interval '1 day' ELSE interval '2 days' END
       AND c.suspended_at IS NULL
     GROUP BY 1, 2`);
  for (const r of remind) {
    for (const to of await societyContacts(r.sid)) {
      void sendMemberNotice({ to, subject: `${r.n} alert${r.n === 1 ? '' : 's'} waiting in ${r.name}`,
        text: `${r.n} alert${r.n === 1 ? ' has' : 's have'} been waiting for a Society Admin in ${r.name}. Please review ${r.n === 1 ? 'it' : 'them'}: ${PRODUCT_URL}/dashboard/scanner\n\nAlerts not dealt with are passed to the new.vote team, who may suspend the Society.` })
        .catch(err => console.error('[alerts] remind', err));
    }
    await pool.query('UPDATE content_alerts SET reminded_at = now() WHERE id = ANY($1)', [r.ids]);
  }
  const { rows: esc } = await pool.query(
    `UPDATE content_alerts ca SET escalated_at = now()
     WHERE ca.status = 'pending' AND ca.report_route IS DISTINCT FROM 'platform' AND ca.escalated_at IS NULL AND ca.customer_id IS NOT NULL
       AND ca.created_at < now() - CASE WHEN ca.involves_minor THEN interval '3 days' ELSE interval '7 days' END
     RETURNING ca.customer_id`);
  if (esc.length) {
    const { sendContactNotification } = await import('./postmark');
    void sendContactNotification({ name: 'new.vote', email: 'contact@new.vote', subject: `Overdue alerts: ${esc.length} escalated`,
      message: `${esc.length} alert${esc.length === 1 ? '' : 's'} in ${new Set(esc.map(e => e.customer_id)).size} Society(ies) have gone unanswered. See Admin → Societies (Overdue).`,
      context: 'new.vote moderation notices' }).catch(() => {});
  }
}
