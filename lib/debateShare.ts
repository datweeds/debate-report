// What a shared debate link shows in previews (WhatsApp, email, social sites): the debate's own
// title, description and picture, but only for a debate anyone may read without logging in.
// Anything else (members only, signed-in only, sealed) keeps the standard new.vote preview.
import { stat } from 'fs/promises';
import path from 'path';
import pool from '@/lib/db';
import { getDebateAccess } from '@/lib/debateAccess';
import { debateE2E, openDebateText } from '@/lib/debateCrypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ShareableDebate = { id: string; title: string; description: string | null; imageFile: string | null; imageVersion: number };

export async function shareableDebate(id: string | null | undefined): Promise<ShareableDebate | null> {
  if (!id || !UUID.test(id)) return null;
  const { rows: [d] } = await pool.query(
    `SELECT id, stat_title, stat_description, image_path, customer_id, created_by, debate_visibility, visitor_visible
     FROM statements WHERE id = $1 AND stat_type = 'resolution'`, [id]);
  if (!d) return null;
  // As a visitor who isn't logged in would see it
  if (!(await getDebateAccess(null, d)).viewable) return null;
  if (await debateE2E(d.id)) return null;
  const title = (await openDebateText(d.stat_title))?.trim();
  if (!title) return null;
  const description = (await openDebateText(d.stat_description))?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || null;

  // The picture, if it's one of the debate images on disk
  let imageFile: string | null = null, imageVersion = 0;
  const p = typeof d.image_path === 'string' ? d.image_path : '';
  if (/^\/uploads\/debates\/[\w.-]+$/.test(p)) {
    const file = path.join(process.cwd(), 'public', p);
    const s = await stat(file).catch(() => null);
    if (s?.isFile()) { imageFile = file; imageVersion = Math.floor(s.mtimeMs / 1000); }
  }
  return { id: d.id, title, description, imageFile, imageVersion };
}
