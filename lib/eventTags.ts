// Event tags: each Society's own set, managed by its Society Admins. Every event
// has at least one; a Society starts with "General", which existing events get. Server-only.

import type { PoolClient } from 'pg';
import pool from './db';
import { openRows, sealText } from './societyCrypto';
import { UUID_RE } from './tasks';

export const DEFAULT_TAG = { name: 'General', color: '#3b82f6' };
export const MAX_TAGS = 30;
export type EventTag = { id: string; name: string; color: string; sort_order: number };

/** The Society's tags, created as "General" (given to every event so far) the first time they're needed. */
export async function eventTags(societyId: number): Promise<EventTag[]> {
  const q = 'SELECT id, name, color, sort_order FROM society_event_tags WHERE customer_id = $1 ORDER BY sort_order, created_at';
  let { rows } = await pool.query(q, [societyId]);
  if (!rows.length) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`event_tags:${societyId}`]);
      const { rows: again } = await client.query('SELECT 1 FROM society_event_tags WHERE customer_id = $1', [societyId]);
      if (!again.length) {
        const { rows: [t] } = await client.query(
          'INSERT INTO society_event_tags (customer_id, name, color, sort_order) VALUES ($1, $2, $3, 0) RETURNING id',
          [societyId, await sealText(societyId, DEFAULT_TAG.name), DEFAULT_TAG.color]);
        await client.query(
          `INSERT INTO society_event_tag_links (event_id, tag_id)
           SELECT e.id, $2 FROM society_events e WHERE e.customer_id = $1 ON CONFLICT DO NOTHING`, [societyId, t.id]);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    ({ rows } = await pool.query(q, [societyId]));
  }
  return openRows(societyId, rows, ['name']);
}

/** The tag ids sent with an event: at least one, all the Society's own. */
export async function readTagIds(societyId: number, v: unknown): Promise<string[] | string> {
  if (!Array.isArray(v) || !v.length) return 'Choose at least one tag';
  const ids = [...new Set(v.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)))];
  if (ids.length !== v.length) return 'A tag isn’t valid';
  const { rows } = await pool.query('SELECT id FROM society_event_tags WHERE customer_id = $1 AND id = ANY($2::uuid[])', [societyId, ids]);
  if (rows.length !== ids.length) return 'A tag has been deleted: reload the page and try again';
  return ids;
}

/** Replace these events' tags. */
export async function setEventTags(db: PoolClient | typeof pool, eventIds: string[], tagIds: string[]) {
  if (!eventIds.length) return;
  await db.query('DELETE FROM society_event_tag_links WHERE event_id = ANY($1::uuid[])', [eventIds]);
  await db.query(
    `INSERT INTO society_event_tag_links (event_id, tag_id)
     SELECT e, t FROM unnest($1::uuid[]) e CROSS JOIN unnest($2::uuid[]) t ON CONFLICT DO NOTHING`, [eventIds, tagIds]);
}

