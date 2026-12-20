// Top tips (server). Tips are site-wide, written by the Sys Admin. Each member's own
// state (tips switched off, which tips they've seen) is in user_tip_state.
import pool from '@/lib/db';
import { isTarget, isTipKind, paragraphs, type Tip } from '@/lib/tipTargets';

export const TIP_COLUMNS = 'id, kind, target, audience, title, body, guide_href, guide_label, sort_order, active';

/** Whether this user runs any Society (sees tips for Society Admins). */
async function isSocietyAdmin(userId: string, tier?: string): Promise<boolean> {
  if (tier === 'moderator') return true;
  const { rows } = await pool.query(
    `SELECT 1 FROM customer_roles WHERE user_id = $1 AND role = 'customer_admin' LIMIT 1`, [userId]);
  return rows.length > 0;
}

export type TipState = { off: boolean; seen: number[] };

export async function tipState(userId: string): Promise<TipState> {
  const { rows: [r] } = await pool.query('SELECT tips_off, seen FROM user_tip_state WHERE user_id = $1', [userId]);
  return { off: !!r?.tips_off, seen: r?.seen ?? [] };
}

/** The active tips this user may see, in order. */
export async function tipsFor(userId: string, tier?: string): Promise<Tip[]> {
  const admin = await isSocietyAdmin(userId, tier);
  const { rows } = await pool.query(
    `SELECT ${TIP_COLUMNS} FROM tips WHERE active AND ($1 OR audience = 'all') ORDER BY sort_order, id`, [admin]);
  return rows;
}

export async function setTipState(userId: string, patch: { off?: boolean; seen?: number; reset?: boolean }) {
  await pool.query('INSERT INTO user_tip_state (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
  if (patch.off !== undefined || patch.reset) {
    await pool.query(
      `UPDATE user_tip_state SET tips_off = COALESCE($2, tips_off), seen = CASE WHEN $3 THEN '{}'::int[] ELSE seen END, updated_at = now()
       WHERE user_id = $1`, [userId, patch.off ?? null, !!patch.reset]);
  }
  if (patch.seen !== undefined) {
    await pool.query(
      `UPDATE user_tip_state SET seen = array_append(seen, $2::int), updated_at = now()
       WHERE user_id = $1 AND NOT ($2::int = ANY(seen))`, [userId, patch.seen]);
  }
}

/** Tips show on every TIP_EVERY-th visit to Home: the 3rd, 6th, 9th… (never the first). */
export const TIP_EVERY = 3;

/** Count a visit to Home; true when this visit should show a tip. */
export async function countHomeVisit(userId: string): Promise<boolean> {
  const { rows: [r] } = await pool.query(
    `INSERT INTO user_tip_state (user_id, home_visits) VALUES ($1, 1)
     ON CONFLICT (user_id) DO UPDATE SET home_visits = user_tip_state.home_visits + 1
     RETURNING home_visits`, [userId]);
  return r.home_visits % TIP_EVERY === 0;
}

const MAX_BODY = 1500;

/** Check a tip from the editor; returns the clean values or an error. */
export function cleanTip(b: Record<string, unknown>): { tip?: Omit<Tip, 'id'>; error?: string } {
  const kind = b.kind;
  if (!isTipKind(kind)) return { error: 'Choose whether the tip is about a Society tool or a menu option' };
  if (!isTarget(kind, b.target)) return { error: 'Choose what the tip is about' };
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  if (!title || title.length > 120) return { error: 'Give the tip a title (up to 120 characters)' };
  const body = typeof b.body === 'string' ? b.body.replace(/\r\n/g, '\n').trim() : '';
  const paras = paragraphs(body);
  if (!paras.length) return { error: 'Write the tip' };
  if (paras.length > 2) return { error: 'A tip can have at most 2 paragraphs (separated by a blank line)' };
  if (body.length > MAX_BODY) return { error: `A tip can be at most ${MAX_BODY} characters` };
  const href = typeof b.guide_href === 'string' ? b.guide_href.trim() : '';
  if (href && !/^\/[^/\\]/.test(href) && !/^https:\/\//.test(href)) return { error: 'The guide link must start with / (a page on new.vote) or https://' };
  const label = typeof b.guide_label === 'string' ? b.guide_label.trim().slice(0, 80) : '';
  const audience = b.audience === 'admin' ? 'admin' : 'all';
  const sort = Number.isFinite(Number(b.sort_order)) ? Math.round(Number(b.sort_order)) : 0;
  return { tip: {
    kind, target: b.target as string, audience, title, body: paras.join('\n\n'),
    guide_href: href || null, guide_label: href ? (label || null) : null,
    sort_order: sort, active: b.active !== false,
  } };
}
