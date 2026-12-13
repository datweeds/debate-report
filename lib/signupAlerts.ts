import pool from './db';
import { pushToUser } from './push';
import { getSetting } from './siteSettings';

// A push alert to every Sys Admin when someone creates an account. Switched on and off in
// Admin → Users (site setting below); on by default while new.vote is being built.
// The alert shows only the new public username and the running total, since it may appear on a locked screen.

export const SIGNUP_ALERTS_KEY = 'signup_push_alerts';
export const signupAlertsOn = () => getSetting<boolean>(SIGNUP_ALERTS_KEY, true);

export async function alertSysAdminsOfSignup(handle: string, newUserId: string) {
  if (!await signupAlertsOn()) return;
  const { rows: admins } = await pool.query(
    `SELECT id FROM users WHERE is_sys_admin AND id <> $1 AND COALESCE(user_status, '') <> 'closed'`, [newUserId]);
  if (!admins.length) return;
  const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int AS n FROM users WHERE COALESCE(user_status, '') <> 'closed'`);
  const payload = {
    title: 'New account on new.vote',
    body: `@${handle} just registered. ${n} account${n === 1 ? '' : 's'} in total.`,
    url: '/admin?tab=users',
    tag: `signup-${newUserId}`,
  };
  await Promise.all(admins.map(a => pushToUser(a.id, payload)));
}
