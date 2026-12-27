// Messages between members (or visitors) and a Society's team: the Library team (librarians, and
// Society Admins, who are librarians too) or the Society Admins. A conversation belongs to the team,
// so everyone on it sees it; there are no private one-to-one messages. Text is always sealed at rest.
//
// Team replies reach the person by email (to their confirmed account address, or the address a
// visitor gave) and by notification on their devices (if they have an account with notifications on).
// Emails come from new.vote, named after the team member and the Society, with Reply-To set to that
// team member's own confirmed address (or the Society's contact address), so an email reply goes to them.
// Server-only.

import type { NextRequest } from 'next/server';
import pool from './db';
import { getSessionFromRequest, type SessionPayload } from './auth';
import { getSocietyAccess } from './societies';
import { openRows, sealText } from './societyCrypto';
import { pushToUsers } from './push';
import { PRODUCT_URL, sendSocietyMessage } from './postmark';
import { UUID_RE } from './tasks';

export type Inbox = 'library' | 'admins';
export const INBOXES: Inbox[] = ['library', 'admins'];
export const INBOX_NAME: Record<Inbox, string> = { library: 'Library', admins: 'Society Admins' };
export const MAX_BODY = 5000, MAX_SUBJECT = 150;

export type MsgAccess = {
  societyId: number; societyName: string; session: SessionPayload; userId: string;
  isMember: boolean; isAdmin: boolean; libraryOn: boolean;
  inboxes: Inbox[];            // the teams this person is on
  privateSociety: boolean;
};

/** A signed-in member's (or team member's) access to a Society's messages. */
export async function msgAccess(req: NextRequest, rawId: string): Promise<MsgAccess | null> {
  const sid = parseInt(rawId, 10);
  const session = await getSessionFromRequest(req);
  if (!session || isNaN(sid)) return null;
  const a = await getSocietyAccess(session, sid);
  if (!a || !(a.isMember || a.isModerator) || a.closed) return null;
  const { rows: [c] } = await pool.query('SELECT name, enabled_extensions, visibility FROM customers WHERE id = $1', [sid]);
  const libraryOn = (c.enabled_extensions ?? []).includes('library');
  const inboxes: Inbox[] = [];
  if (libraryOn) {
    if (a.isModerator) inboxes.push('library');
    else {
      const { rows } = await pool.query('SELECT 1 FROM library_librarians WHERE customer_id = $1 AND user_id::text = $2', [sid, session.sub]);
      if (rows.length) inboxes.push('library');
    }
  }
  if (a.isModerator) inboxes.push('admins');
  return { societyId: sid, societyName: c.name, session, userId: session.sub, isMember: true, isAdmin: a.isModerator, libraryOn, inboxes, privateSociety: c.visibility !== 'public' };
}

export const readInbox = (v: unknown): Inbox | null => (INBOXES as unknown[]).includes(v) ? v as Inbox : null;
export function readBody(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\r\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  return t ? t.slice(0, MAX_BODY) : null;
}
export const readSubject = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ') : fallback).slice(0, MAX_SUBJECT);

// Sending limits, to stop floods: per person (or address) per hour
const sent = new Map<string, number[]>();
export function tooMany(key: string, perHour: number): boolean {
  const now = Date.now();
  const list = (sent.get(key) ?? []).filter(t => now - t < 3600_000);
  if (list.length >= perHour) { sent.set(key, list); return true; }
  list.push(now); sent.set(key, list);
  if (sent.size > 5000) for (const [k, v] of sent) if (!v.some(t => now - t < 3600_000)) sent.delete(k);
  return false;
}

// ── The team ─────────────────────────────────────────────────────────────────

/** Everyone on a team: Society Admins, plus (for the Library) the librarians they chose. */
export async function teamOf(sid: number, inbox: Inbox): Promise<string[]> {
  const { rows } = await pool.query(
    `SELECT user_id::text AS id FROM customer_roles WHERE tenant_id = $1 AND role = 'customer_admin'
     ${inbox === 'library' ? 'UNION SELECT user_id::text FROM library_librarians WHERE customer_id = $1' : ''}`, [sid]);
  return rows.map(r => r.id);
}

async function tellTeam(sid: number, inbox: Inbox, threadId: string, exceptId: string | null, line: string) {
  const team = (await teamOf(sid, inbox)).filter(id => id !== exceptId);
  const { rows: [s] } = await pool.query('SELECT name FROM customers WHERE id = $1', [sid]);
  if (!team.length || !s) return;
  await pushToUsers(team, { title: `New message for the ${inbox === 'library' ? 'Library' : 'Society Admins'} – ${s.name}`, body: line,
    url: `/society/${sid}/messages?inbox=${inbox}&thread=${threadId}`, tag: `${sid}:inbox:${threadId}` }, { kind: 'inbox', societyId: sid });
}

// ── Starting and replying ────────────────────────────────────────────────────

type Party = { memberId: string } | { guestName: string; guestEmail: string; memberId?: string | null };

/** A new conversation, from a member or visitor to a team, or from a team member to a member. */
export async function startThread(sid: number, inbox: Inbox, who: Party, subject: string, body: string,
  by: { role: 'member' | 'guest' | 'staff'; authorId: string | null; titleId?: string | null; holdId?: string | null }): Promise<string> {
  const guest = 'guestEmail' in who;
  const { rows: [t] } = await pool.query(
    `INSERT INTO society_threads (customer_id, inbox, member_id, guest_name, guest_email, subject, title_id, hold_id, started_by, unread_staff, unread_member)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [sid, inbox, who.memberId ?? null, guest ? await sealText(sid, who.guestName, true) : null, guest ? await sealText(sid, who.guestEmail, true) : null,
      await sealText(sid, subject, true), by.titleId ?? null, by.holdId ?? null, by.role, by.role !== 'staff', by.role === 'staff']);
  // A team member's first message is added (and sent) by staffSend
  if (by.role !== 'staff') await addMessage(sid, t.id, body, false, by.authorId);
  if (by.role !== 'staff') void tellTeam(sid, inbox, t.id, by.authorId, 'Open new.vote to read it.').catch(e => console.error('[messages] team', e));
  return t.id;
}

async function addMessage(sid: number, threadId: string, body: string, fromStaff: boolean, authorId: string | null, channels: string[] = []) {
  const { rows: [m] } = await pool.query(
    'INSERT INTO society_messages (thread_id, customer_id, from_staff, author_id, body, channels) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [threadId, sid, fromStaff, authorId, await sealText(sid, body, true), channels]);
  await pool.query(
    `UPDATE society_threads SET last_at = now(), archived = false, ${fromStaff ? 'unread_member = true' : 'unread_staff = true'} WHERE id = $1`, [threadId]);
  return m.id as string;
}

/** A member (or the account holder a conversation is with) replies to the team. */
export async function memberReply(sid: number, threadId: string, userId: string, body: string) {
  await addMessage(sid, threadId, body, false, userId);
  const { rows: [t] } = await pool.query('SELECT inbox FROM society_threads WHERE id = $1', [threadId]);
  void tellTeam(sid, t.inbox, threadId, userId, 'A reply: open new.vote to read it.').catch(e => console.error('[messages] team', e));
}

/** Where a team reply can reach the person: their confirmed email (or a visitor's address) and/or notifications. */
export async function reachOfThread(sid: number, t: { member_id: string | null; guest_email: string | null }) {
  let email: string | null = t.guest_email, push = false;
  if (t.member_id) {
    const { rows: [u] } = await pool.query(
      `SELECT CASE WHEN u.email_verified_at IS NOT NULL THEN u.email END AS email,
              EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u.id)
                AND NOT COALESCE(p.muted_kinds, '{}') @> ARRAY['inbox']::text[] AND NOT COALESCE(p.muted_societies, '{}') @> ARRAY[$2]::int[] AS push
       FROM users u LEFT JOIN push_prefs p ON p.user_id = u.id WHERE u.id = $1`, [t.member_id, sid]);
    email = u?.email ?? email; push = !!u?.push;
  }
  return { email, push };
}

/** The address a team member's emails can be answered at: theirs if confirmed, else the Society's contact address. */
async function replyToOf(sid: number, staffId: string): Promise<{ name: string; replyTo: string | null }> {
  const { rows: [u] } = await pool.query(
    `SELECT user_full_name, user_handle, CASE WHEN email_verified_at IS NOT NULL THEN email END AS email FROM users WHERE id = $1`, [staffId]);
  let replyTo: string | null = u?.email ?? null;
  if (!replyTo) {
    const { societyContact } = await import('./adminObligations');
    const c = await societyContact(sid);
    replyTo = c.email && c.verified ? c.email : null;
  }
  return { name: u?.user_full_name || (u?.user_handle ? `@${u.user_handle}` : 'The team'), replyTo };
}

/** A team member's reply, or their first message: kept, then sent by email and/or notification. */
export async function staffSend(sid: number, threadId: string, staffId: string, body: string): Promise<{ channels: string[]; replyTo: string | null }> {
  const { rows: [raw] } = await pool.query('SELECT * FROM society_threads WHERE id = $1 AND customer_id = $2', [threadId, sid]);
  const [t] = await openRows(sid, [raw], ['subject', 'guest_email']);
  const reach = await reachOfThread(sid, t);
  const { rows: [s] } = await pool.query('SELECT name FROM customers WHERE id = $1', [sid]);
  const team = t.inbox === 'library' ? 'Library' : 'Society Admins';
  const me = await replyToOf(sid, staffId);
  const channels: string[] = [];
  const link = `${PRODUCT_URL}/society/${sid}/messages?thread=${threadId}`;
  if (reach.email) {
    await sendSocietyMessage({
      to: reach.email, fromName: `${me.name}, ${team} – ${s.name}`, replyTo: me.replyTo,
      subject: `${t.subject} – ${s.name}`,
      text: `${body}\n\n— ${me.name}, ${team}, ${s.name}\n\n${me.replyTo ? 'Reply to this email to answer them directly' : 'To answer, open the conversation on new.vote'}${t.member_id ? `: ${link}` : '.'}`,
    });
    channels.push('email');
  }
  if (reach.push && t.member_id) {
    await pushToUsers([t.member_id], { title: `Message from the ${team} – ${s.name}`, body: 'Open new.vote to read it.', url: `/society/${sid}/messages?thread=${threadId}`,
      tag: `${sid}:inbox:${threadId}` }, { kind: 'inbox', societyId: sid });
    channels.push('push');
  }
  await addMessage(sid, threadId, body, true, staffId, channels);
  return { channels, replyTo: me.replyTo };
}

// ── Reading ──────────────────────────────────────────────────────────────────

export type ThreadRow = {
  id: string; inbox: Inbox; subject: string; started_by: string; archived: boolean; unread: boolean; last_at: string; created_at: string;
  with: { id: string | null; handle: string | null; name: string | null; guest: boolean; email?: string | null };
  title: { id: string; title: string } | null; hold_id: string | null; last: { from_staff: boolean; text: string }; count: number;
};

async function threadRows(sid: number, where: string, args: unknown[], forStaff: boolean): Promise<ThreadRow[]> {
  const { rows } = await pool.query(
    `SELECT t.*, u.user_handle, u.user_full_name,
            (SELECT count(*)::int FROM society_messages m WHERE m.thread_id = t.id) AS n,
            (SELECT m.body FROM society_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_body,
            (SELECT m.from_staff FROM society_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last_staff,
            bt.title AS book_title
     FROM society_threads t LEFT JOIN users u ON u.id = t.member_id LEFT JOIN library_titles bt ON bt.id = t.title_id
     WHERE t.customer_id = $1 AND ${where} ORDER BY t.last_at DESC LIMIT 1000`, [sid, ...args]);
  const opened = await openRows(sid, rows, ['subject', 'guest_name', 'guest_email', 'last_body', 'book_title']);
  return opened.map(r => ({
    id: r.id, inbox: r.inbox, subject: r.subject, started_by: r.started_by, archived: r.archived,
    unread: forStaff ? r.unread_staff : r.unread_member, last_at: new Date(r.last_at).toISOString(), created_at: new Date(r.created_at).toISOString(),
    with: { id: r.member_id, handle: r.user_handle ?? null, name: r.user_full_name ?? r.guest_name ?? null, guest: !r.member_id && !!r.guest_email,
      ...(forStaff && !r.member_id ? { email: r.guest_email } : {}) },
    title: r.title_id && r.book_title ? { id: r.title_id, title: r.book_title } : null, hold_id: r.hold_id,
    last: { from_staff: r.last_staff, text: String(r.last_body ?? '').slice(0, 160) }, count: r.n,
  }));
}

const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** A team's conversations: open or archived, searched across subjects, names and every message. */
export async function teamThreads(sid: number, inbox: Inbox, opts: { q?: string; status?: 'open' | 'archived' | 'all' | 'unread' }) {
  const status = opts.status ?? 'open';
  const cond = status === 'open' ? 'NOT t.archived' : status === 'archived' ? 't.archived' : status === 'unread' ? 't.unread_staff' : 'true';
  let list = await threadRows(sid, `t.inbox = $2 AND ${cond}`, [inbox], true);
  const words = fold(opts.q ?? '').split(/\s+/).filter(Boolean);
  if (words.length && list.length) {
    const { rows } = await pool.query('SELECT thread_id, body FROM society_messages WHERE thread_id = ANY($1::uuid[])', [list.map(t => t.id)]);
    const bodies = new Map<string, string>();
    for (const m of await openRows(sid, rows, ['body'])) bodies.set(m.thread_id, `${bodies.get(m.thread_id) ?? ''} ${m.body}`);
    list = list.filter(t => {
      const hay = fold([t.subject, t.with.name, t.with.handle, t.with.email, t.title?.title, bodies.get(t.id)].filter(Boolean).join(' '));
      return words.every(w => hay.includes(w));
    });
  }
  const { rows: [c] } = await pool.query(
    `SELECT count(*) FILTER (WHERE unread_staff AND NOT archived)::int AS unread, count(*) FILTER (WHERE NOT archived)::int AS open
     FROM society_threads WHERE customer_id = $1 AND inbox = $2`, [sid, inbox]);
  return { threads: list, counts: c };
}

/** A member's own conversations with the Society's teams. */
export const memberThreads = (sid: number, userId: string) => threadRows(sid, 't.member_id = $2', [userId], false);

/** One conversation and its messages. Marks it read for whoever is reading. */
export async function threadDetail(sid: number, threadId: string, viewer: { userId: string; staffInboxes: Inbox[] }) {
  if (!UUID_RE.test(threadId)) return null;
  const { rows: [raw] } = await pool.query('SELECT * FROM society_threads WHERE id = $1 AND customer_id = $2', [threadId, sid]);
  if (!raw) return null;
  const asStaff = viewer.staffInboxes.includes(raw.inbox);
  const asMember = raw.member_id === viewer.userId;
  if (!asStaff && !asMember) return null;
  const [t] = await threadRows(sid, 't.id = $2', [threadId], asStaff);
  const { rows } = await pool.query(
    `SELECT m.id, m.from_staff, m.body, m.channels, m.created_at, m.author_id::text AS author_id, u.user_handle, u.user_full_name
     FROM society_messages m LEFT JOIN users u ON u.id = m.author_id WHERE m.thread_id = $1 ORDER BY m.created_at`, [threadId]);
  const msgs = await openRows(sid, rows, ['body']);
  // Read on every side the viewer is on: a librarian can also be the member a library conversation is with
  await pool.query(`UPDATE society_threads SET ${[asStaff && 'unread_staff = false', asMember && 'unread_member = false'].filter(Boolean).join(', ')} WHERE id = $1`, [threadId]);
  const [opened] = await openRows(sid, [raw], ['guest_email']);
  return {
    thread: t, asStaff,
    reach: asStaff ? await reachOfThread(sid, opened) : null,
    messages: msgs.map(m => ({
      id: m.id, from_staff: m.from_staff, body: m.body, created_at: new Date(m.created_at).toISOString(),
      // Members see who on the team wrote; the team sees each other too
      author: m.author_id ? { id: m.author_id, handle: m.user_handle, name: m.user_full_name ?? null } : null,
      channels: asStaff ? m.channels : undefined, mine: m.author_id === viewer.userId,
    })),
  };
}

/** Unread conversations, for badges: per team (for team members) and the member's own. */
export async function unreadCounts(sid: number, userId: string, inboxes: Inbox[]) {
  const { rows } = await pool.query(
    `SELECT inbox, count(*) FILTER (WHERE unread_staff AND NOT archived)::int AS n FROM society_threads
     WHERE customer_id = $1 AND inbox = ANY($2::text[]) GROUP BY inbox`, [sid, inboxes]);
  const { rows: [m] } = await pool.query('SELECT count(*)::int AS n FROM society_threads WHERE customer_id = $1 AND member_id = $2 AND unread_member', [sid, userId]);
  return { team: Object.fromEntries(rows.map(r => [r.inbox, r.n])) as Partial<Record<Inbox, number>>, mine: m.n as number };
}
