// Deletion requested: deleting a Society doesn't erase it at once. It is closed (on no menu
// or list, and no one but its Society Admins can open it) and held for 30 days, during which
// a Sys Admin can reinstate it on request. Its members are told. When the 30 days are up the
// hourly pass erases it for good (lib/societyDelete). Server-only.

import pool from './db';
import { cancelAllFor } from './billing';
import { deleteSociety, reportHold } from './societyDelete';
import { pushToUsers } from './push';
import { sendMemberNotice } from './postmark';

export const HOLD_DAYS = 30;
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://new.vote';

export const fmtDay = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

/** Close the Society and hold it for 30 days before it's erased; tell its members. */
export async function requestSocietyDeletion(id: number, byUserId: string): Promise<{ name: string; purgeAfter: string; notified: number }> {
  const { rows: [c] } = await pool.query(
    `UPDATE customers SET status = 'closed', deletion_requested_at = now(), deletion_requested_by = $2,
            purge_after = now() + make_interval(days => ${HOLD_DAYS}), updated_at = now()
     WHERE id = $1 AND deletion_requested_at IS NULL
     RETURNING name, purge_after`, [id, byUserId]);
  if (!c) throw new Error('Deletion has already been requested for this Society.');
  // Its plan stops now, so nothing is charged for a Society on its way out
  await cancelAllFor({ kind: 'society', id }).catch(e => console.error('[society deletion] billing', id, e));
  const notified = await tellMembers(id, c.name, byUserId, c.purge_after);
  console.log(`[society deletion] ${id} “${c.name}” requested by ${byUserId}; erased after ${c.purge_after.toISOString()}; ${notified} members told`);
  return { name: c.name, purgeAfter: c.purge_after.toISOString(), notified };
}

// Every member and Society Admin except whoever deleted it: a notification on their devices,
// and an email to those with a verified address
async function tellMembers(id: number, name: string, byUserId: string, purgeAfter: Date): Promise<number> {
  const { rows } = await pool.query(
    `SELECT u.id::text AS id, CASE WHEN u.email_verified_at IS NOT NULL AND u.email <> '' THEN u.email END AS email
     FROM users u
     WHERE u.id::text IN (SELECT user_id::text FROM customer_members WHERE customer_id = $1
                          UNION SELECT user_id::text FROM customer_roles WHERE tenant_id = $1 AND role = 'customer_admin')
       AND u.id::text <> $2 AND u.user_status IS DISTINCT FROM 'closed'`, [id, byUserId]);
  if (!rows.length) return 0;
  const when = fmtDay(purgeAfter);
  await pushToUsers(rows.map(r => r.id as string), {
    title: `“${name}” has been deleted`,
    body: `Its Society Admin has deleted it. Everything in it will be erased on ${when}.`,
    url: '/my-stuff', tag: `${id}:deleted`,
  }, { kind: 'messages', societyId: id }).catch(e => console.error('[society deletion] push', id, e));
  const text = [
    'Hello,',
    `The Society “${name}” on new.vote has been deleted by its Society Admin, and is no longer available.`,
    `Everything in it, including its debates, discussions, documents and files, events, polls, projects and tasks, will be permanently erased on ${when}.`,
    `Until then it can still be restored. If you think this is a mistake, please contact the Society Admin, or contact new.vote at ${BASE_URL}/contact.`,
    `You’re receiving this because you are a member of “${name}”.`,
  ].join('\n\n');
  for (const r of rows) if (r.email) await sendMemberNotice({ to: r.email, subject: `“${name}” has been deleted`, text });
  return rows.length;
}

/** A Sys Admin brings a Society back from the holding area, open as before. */
export async function reinstateSociety(id: number, bySysAdmin: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    `UPDATE customers SET status = 'active', deletion_requested_at = NULL, deletion_requested_by = NULL, purge_after = NULL, updated_at = now()
     WHERE id = $1 AND deletion_requested_at IS NOT NULL`, [id]);
  if (rowCount) console.log(`[society deletion] ${id} reinstated by ${bySysAdmin}`);
  return !!rowCount;
}

/** Hourly: erase the Societies whose 30 days are up. One with a report of possibly illegal
 *  content still waiting for review stays until it has been reviewed. */
export async function purgeDueSocieties(): Promise<void> {
  const { rows } = await pool.query(
    `SELECT id FROM customers WHERE purge_after IS NOT NULL AND purge_after <= now() AND status = 'closed'
       AND NOT is_default AND NOT is_demo
     ORDER BY purge_after LIMIT 20`);
  for (const { id } of rows) {
    if (await reportHold(id)) continue;
    try { await deleteSociety(id, 'the 30-day deletion hold ending'); }
    catch (e) { console.error('[society deletion] purge', id, e); }
  }
}
