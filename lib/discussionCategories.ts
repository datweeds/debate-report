// Discussion categories: each Society's own list, managed by its Society Admins.
// Every discussion is in exactly one. A Society starts with "General". A discussion
// with no category (started before categories, from a principle, or whose category
// was deleted) belongs to the first one in the list. Server-only.

import pool from './db';
import { openRows, sealText } from './societyCrypto';
import { UUID_RE } from './discussions';

export const DEFAULT_CATEGORY = { name: 'General', color: '#3b82f6' };
export const MAX_CATEGORIES = 30;
export type DiscussionCategory = { id: string; name: string; color: string; sort_order: number };

/** The Society's categories, in order; "General" is created the first time they're needed. */
export async function discussionCategories(societyId: number): Promise<DiscussionCategory[]> {
  const q = 'SELECT id, name, color, sort_order FROM society_discussion_categories WHERE customer_id = $1 ORDER BY sort_order, created_at';
  let { rows } = await pool.query(q, [societyId]);
  if (!rows.length) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`discussion_categories:${societyId}`]);
      const { rows: again } = await client.query('SELECT 1 FROM society_discussion_categories WHERE customer_id = $1', [societyId]);
      if (!again.length) {
        await client.query(
          'INSERT INTO society_discussion_categories (customer_id, name, color, sort_order) VALUES ($1, $2, $3, 0)',
          [societyId, await sealText(societyId, DEFAULT_CATEGORY.name), DEFAULT_CATEGORY.color]);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    ({ rows } = await pool.query(q, [societyId]));
  }
  return openRows(societyId, rows, ['name']) as Promise<DiscussionCategory[]>;
}

/** The category a discussion is in: its own if it still exists, else the first. */
export const categoryOf = (cats: DiscussionCategory[], id: string | null | undefined) =>
  cats.some(c => c.id === id) ? id! : cats[0].id;

/** The category sent with a discussion: one of the Society's own (none sent: the first). */
export async function readCategoryId(societyId: number, v: unknown): Promise<string | { error: string }> {
  const cats = await discussionCategories(societyId);
  if (v == null || v === '') return cats[0].id;
  if (typeof v !== 'string' || !UUID_RE.test(v) || !cats.some(c => c.id === v)) {
    return { error: 'That category has been deleted: reload the page and try again' };
  }
  return v;
}
