import crypto from 'crypto';
import pool from './db';
import { icsCalendar, icsEventLines } from './events';
import { openRows } from './societyCrypto';
import { sealedSection } from './sealed/server';

// Calendar links: a member's secret iCal feed of a Society's events. Calendar apps (Proton, Apple,
// Google, Outlook) fetch it from their own servers, so it works without signing in: the secret in
// the link is the only key. Only its hash is stored. A link works only while the Society allows
// calendar links, the person is still a member, and the calendar isn't sealed.

export const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'https://new.vote';
const hash = (raw: string) => crypto.createHash('sha256').update(raw).digest('hex');
export const feedUrl = (raw: string) => `${BASE_URL}/api/cal/${raw}.ics`;

/** Make (or replace) this member's link. Returns the secret, which is shown once. */
export async function createFeed(societyId: number, userId: string): Promise<string> {
  const raw = crypto.randomBytes(24).toString('base64url');
  await pool.query(
    `INSERT INTO calendar_feeds (customer_id, user_id, token_hash, agreed_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (customer_id, user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, agreed_at = now(), created_at = now(), last_used_at = NULL`,
    [societyId, userId, hash(raw)]);
  return raw;
}

export async function feedInfo(societyId: number, userId: string) {
  const { rows: [f] } = await pool.query(
    'SELECT created_at, last_used_at FROM calendar_feeds WHERE customer_id = $1 AND user_id = $2', [societyId, userId]);
  return f ? { createdAt: f.created_at as string, lastUsedAt: f.last_used_at as string | null } : null;
}

export async function deleteFeed(societyId: number, userId: string) {
  await pool.query('DELETE FROM calendar_feeds WHERE customer_id = $1 AND user_id = $2', [societyId, userId]);
}

const PAST_DAYS = 31, AHEAD_DAYS = 366;

/** The calendar behind a link, or null when the link doesn't (or no longer) work. */
export async function feedCalendar(raw: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(raw)) return null;
  const { rows: [f] } = await pool.query(
    `SELECT f.id, f.customer_id, f.user_id, f.last_used_at, c.name, c.allow_calendar_feeds, c.status, c.suspended_at, c.disabled_sections,
            EXISTS (SELECT 1 FROM customer_members m WHERE m.customer_id = c.id AND m.user_id = f.user_id::text) AS is_member,
            EXISTS (SELECT 1 FROM customer_roles r WHERE r.tenant_id = c.id AND r.user_id = f.user_id::text AND r.role = 'customer_admin') AS is_admin
     FROM calendar_feeds f JOIN customers c ON c.id = f.customer_id WHERE f.token_hash = $1`, [hash(raw)]);
  if (!f) return null;
  // No longer a member: the link goes for good (rejoining doesn't bring it back)
  if (!f.is_member && !f.is_admin) { await pool.query('DELETE FROM calendar_feeds WHERE id = $1', [f.id]); return null; }
  if (!f.allow_calendar_feeds || f.status === 'closed' || f.suspended_at || (f.disabled_sections ?? []).includes('events')) return null;

  if (!f.last_used_at || Date.now() - new Date(f.last_used_at).getTime() > 3600_000) {
    await pool.query('UPDATE calendar_feeds SET last_used_at = now() WHERE id = $1', [f.id]);
  }
  const url = `${BASE_URL}/society/${f.customer_id}/events`;
  const name = `${f.name} (new.vote)`;
  // A sealed calendar can only be read in members' browsers: the feed says so, with no events
  if (await sealedSection(f.customer_id, 'calendar')) {
    return icsCalendar([], { name, description: `This calendar is sealed (end-to-end encrypted), so it can’t be shared with calendar apps. Open it in new.vote: ${url}` });
  }
  const { rows: events } = await pool.query(
    `SELECT id, title, description, location, starts_at, ends_at, all_day FROM society_events
     WHERE customer_id = $1 AND deleted_at IS NULL
       AND starts_at < now() + make_interval(days => $3)
       AND COALESCE(ends_at, starts_at) > now() - make_interval(days => $2)
     ORDER BY starts_at LIMIT 2000`, [f.customer_id, PAST_DAYS, AHEAD_DAYS]);
  await openRows(f.customer_id, events, ['title', 'description', 'location']);
  const stamp = new Date();
  return icsCalendar(events.map(e => icsEventLines(e, f.name, `${url}?event=${e.id}`, stamp)),
    { name, description: `Events from ${f.name} on new.vote. This is a private link: don’t share it.` });
}
