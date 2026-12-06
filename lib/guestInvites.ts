// Personal invitations and guest previews. A guest is never signed in: they
// hold a guest cookie that lets them read the Societies whose personal
// invitations it claimed, until each expires. With no session they can't post,
// vote, join calls or change anything, by the same checks that stop any
// visitor. Creating a username (or logging in) in that browser makes them a
// member of those Societies. Server-only.
import crypto from 'node:crypto';
import { cache } from 'react';
import pool from './db';
import { generateInviteToken, hashInviteToken } from './societies';
import { getSetting } from './siteSettings';

export const GUEST_COOKIE = 'nv_guest';
export const GUEST_DAYS = 14;
const hash = (v: string) => crypto.createHash('sha256').update(`guest:${v}`).digest('hex');

async function guestCookieValue(): Promise<string | null> {
  try {
    const { cookies } = await import('next/headers');
    return (await cookies()).get(GUEST_COOKIE)?.value ?? null;
  } catch { return null; }   // not in a request (background work)
}

/** The Societies this browser's guest cookie may preview (once per request). */
export const guestSocietyIds = cache(async (): Promise<number[]> => {
  const v = await guestCookieValue();
  if (!v || v.length > 100) return [];
  const { rows } = await pool.query(
    `SELECT customer_id FROM society_guest_invites
     WHERE claimed_cookie_hash = $1 AND revoked_at IS NULL AND joined_at IS NULL AND expires_at > now()`, [hash(v)]);
  return rows.map(r => r.customer_id as number);
});

/** Until when this browser may preview a Society, if it's a guest of it. */
export async function guestUntil(societyId: number): Promise<string | null> {
  const v = await guestCookieValue();
  if (!v) return null;
  const { rows: [r] } = await pool.query(
    `SELECT expires_at FROM society_guest_invites WHERE claimed_cookie_hash = $1 AND customer_id = $2
       AND revoked_at IS NULL AND joined_at IS NULL AND expires_at > now() ORDER BY expires_at DESC LIMIT 1`, [hash(v), societyId]);
  return r ? new Date(r.expires_at).toISOString() : null;
}

/** Count a guest's visit (shown to the Society's Admins): once per page, however many parts of it ask. */
export const noteGuestView = cache(async (societyId: number) => {
  const v = await guestCookieValue();
  if (!v) return;
  await pool.query(
    `UPDATE society_guest_invites SET views = views + 1, last_seen_at = now()
     WHERE claimed_cookie_hash = $1 AND customer_id = $2 AND joined_at IS NULL`, [hash(v), societyId]).catch(() => {});
});

export async function createGuestInvite(societyId: number, recipient: string, createdBy: string, days = GUEST_DAYS) {
  const raw = generateInviteToken();
  const { rows: [r] } = await pool.query(
    `INSERT INTO society_guest_invites (customer_id, token_hash, recipient, created_by, expires_at)
     VALUES ($1, $2, $3, $4, now() + make_interval(days => $5::int)) RETURNING id, expires_at`,
    [societyId, hashInviteToken(raw), recipient, createdBy, days]);
  return { id: r.id as string, path: `/guest/${raw}`, expiresAt: new Date(r.expires_at).toISOString() };
}

export async function lookupGuestInvite(raw: string) {
  if (!raw || raw.length > 100) return null;
  const { rows: [r] } = await pool.query(
    `SELECT g.id, g.customer_id, g.recipient, g.expires_at, g.revoked_at, g.claimed_cookie_hash, g.joined_at,
            c.name AS society_name, c.subdomain AS slug, c.hero_text, c.hero_image, c.description,
            CASE WHEN c.suspended_at IS NOT NULL THEN 'closed' ELSE c.status END AS status,
            COALESCE(u.user_full_name, '@' || u.user_handle) AS inviter
     FROM society_guest_invites g JOIN customers c ON c.id = g.customer_id LEFT JOIN users u ON u.id = g.created_by
     WHERE g.token_hash = $1`, [hashInviteToken(raw)]);
  return r ?? null;
}

/** Claim an invitation for this browser: returns the cookie value to set (new or existing). */
export async function claimGuestInvite(inviteId: string, existingCookie: string | null): Promise<{ cookie: string } | { error: string }> {
  const cookie = existingCookie && existingCookie.length <= 100 ? existingCookie : crypto.randomBytes(24).toString('base64url');
  const { rows: [r] } = await pool.query(
    `UPDATE society_guest_invites SET claimed_cookie_hash = $2, claimed_at = now()
     WHERE id = $1 AND revoked_at IS NULL AND joined_at IS NULL AND expires_at > now()
       AND (claimed_cookie_hash IS NULL OR claimed_cookie_hash = $2) RETURNING id`, [inviteId, hash(cookie)]);
  return r ? { cookie } : { error: 'This invitation has already been opened on another device. Ask the person who sent it for a new one.' };
}

/**
 * The guest has created a username or logged in, in this browser: they join the
 * Societies their invitations were for (a local Society only if they're 18 or over).
 */
export async function convertGuest(cookie: string | undefined | null, userId: string) {
  if (!cookie || cookie.length > 100) return [];
  const { rows } = await pool.query(
    `SELECT id, customer_id FROM society_guest_invites
     WHERE claimed_cookie_hash = $1 AND revoked_at IS NULL AND joined_at IS NULL AND expires_at > now()`, [hash(cookie)]);
  const joined: number[] = [];
  const { addMember } = await import('./societies');
  const { areaJoinProblem } = await import('./ageCheck');
  for (const r of rows) {
    if (await areaJoinProblem(userId, r.customer_id)) continue;   // the member can ask to join once they qualify
    await addMember(r.customer_id, userId, 'guest_invite');
    await pool.query('UPDATE society_guest_invites SET joined_user_id = $2, joined_at = now() WHERE id = $1', [r.id, userId]);
    joined.push(r.customer_id);
  }
  return joined;
}

// ── The words that go with an invitation ────────────────────────────────────
// The template is the site's (set by a Sys Admin); the message is the Society's.
export const DEFAULT_TEMPLATES = {
  personal: `Hi {recipient},

{message}

I'd like to invite you to {society} on new.vote. This link is just for you: open it to look around, with no account needed. It works until {expires}.

{link}

When you'd like to take part, create a username. It takes a minute and needs no personal details.

{inviter}`,
  shared: `Hello,

{message}

You're invited to join {society} on new.vote. Open this link, then create a username (or log in) to join:

{link}

{inviter}`,
  subject: 'An invitation to {society}',
};
export type InviteTemplates = typeof DEFAULT_TEMPLATES;
export async function inviteTemplates(): Promise<InviteTemplates> {
  return { ...DEFAULT_TEMPLATES, ...(await getSetting<Partial<InviteTemplates>>('invite_templates', {})) };
}

/** The finished invitation text: the template, filled in. Empty lines left by a missing message collapse. */
export async function composeInvitation(kind: 'personal' | 'shared', v: { recipient?: string; society: string; inviter: string; message?: string | null; link: string; expires?: string | null }) {
  const t = await inviteTemplates();
  const day = v.expires ? new Date(v.expires).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const fill = (s: string) => s
    .replaceAll('{recipient}', v.recipient ?? '').replaceAll('{society}', v.society).replaceAll('{inviter}', v.inviter)
    .replaceAll('{message}', (v.message ?? '').trim()).replaceAll('{link}', v.link).replaceAll('{expires}', day)
    .replace(/\n{3,}/g, '\n\n').trim();
  return { text: fill(t[kind]), subject: fill(t.subject) };
}
