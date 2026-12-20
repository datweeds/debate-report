// Document tags: each Society's own set, managed by its Society Admins. Members put
// them on documents, notes and links (not sealed ones). Server-only.

import pool from './db';
import { openRows } from './societyCrypto';
import { UUID_RE } from './tasks';

export const MAX_DOC_TAGS = 40;
export type DocTag = { id: string; name: string; color: string; sort_order: number };

/** The Society's document tags, in order. */
export async function docTags(societyId: number): Promise<DocTag[]> {
  const { rows } = await pool.query(
    'SELECT id, name, color, sort_order FROM society_doc_tags WHERE customer_id = $1 ORDER BY sort_order, created_at', [societyId]);
  return openRows(societyId, rows, ['name']);
}

/** Each document's tag ids, in the Society's tag order. */
export async function tagIdsByDoc(docIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!docIds.length) return out;
  const { rows } = await pool.query(
    `SELECT l.document_id, l.tag_id FROM document_tag_links l JOIN society_doc_tags t ON t.id = l.tag_id
     WHERE l.document_id = ANY($1::uuid[]) ORDER BY t.sort_order, t.created_at`, [docIds]);
  for (const r of rows) out.set(r.document_id, [...(out.get(r.document_id) ?? []), r.tag_id]);
  return out;
}

/** Tag ids sent by the browser: none or more, all the Society's own. */
export async function readDocTagIds(societyId: number, v: unknown): Promise<string[] | string> {
  if (!Array.isArray(v)) return 'That wasn’t understood';
  const ids = [...new Set(v.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)))];
  if (ids.length !== new Set(v).size) return 'A tag isn’t valid';
  if (!ids.length) return [];
  const { rows } = await pool.query('SELECT id FROM society_doc_tags WHERE customer_id = $1 AND id = ANY($2::uuid[])', [societyId, ids]);
  if (rows.length !== ids.length) return 'A tag has been deleted: reload the page and try again';
  return ids;
}
