import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { UUID_RE } from '@/lib/tasks';
import { INBOX_NAME, memberThreads, msgAccess, readBody, readInbox, readSubject, staffSend, startThread, teamThreads, tooMany, unreadCounts } from '@/lib/messages';

type Params = { params: Promise<{ id: string }> };

// GET ?inbox=library|admins&q=&status=open|archived|unread|all — a team's conversations (its members only).
// GET (no inbox) — your own conversations with the Society's teams, and which teams you're on.
export async function GET(req: NextRequest, { params }: Params) {
  const a = await msgAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const me = { inboxes: a.inboxes, libraryOn: a.libraryOn, isAdmin: a.isAdmin, societyName: a.societyName };
  const counts = await unreadCounts(a.societyId, a.userId, a.inboxes);
  const inbox = readInbox(sp.get('inbox'));
  if (inbox) {
    if (!a.inboxes.includes(inbox)) return NextResponse.json({ error: 'Only the team can see its messages' }, { status: 403 });
    const status = (['open', 'archived', 'unread', 'all'] as const).find(s => s === sp.get('status')) ?? 'open';
    return NextResponse.json({ ...(await teamThreads(a.societyId, inbox, { q: (sp.get('q') ?? '').slice(0, 200), status })), me, unread: counts },
      { headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ threads: await memberThreads(a.societyId, a.userId), me, unread: counts }, { headers: { 'Cache-Control': 'no-store' } });
}

// POST { inbox, subject?, body, titleId? } — a member writes to a team.
// POST { inbox, to: userId[] | 'all', subject, body } — a team member writes to members (a conversation each).
async function handlePOST(req: NextRequest, { params }: Params) {
  const a = await msgAccess(req, (await params).id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const inbox = readInbox(b.inbox);
  if (!inbox || (inbox === 'library' && !a.libraryOn)) return NextResponse.json({ error: 'Choose who to write to' }, { status: 400 });
  const body = readBody(b.body);
  if (!body) return NextResponse.json({ error: 'Write a message' }, { status: 400 });
  const sid = a.societyId;

  if (b.to !== undefined) {
    if (!a.inboxes.includes(inbox)) return NextResponse.json({ error: `Only the ${INBOX_NAME[inbox]} can write as the ${INBOX_NAME[inbox]}` }, { status: 403 });
    const { rows } = await pool.query(
      `SELECT DISTINCT user_id::text AS id FROM (SELECT user_id::text FROM customer_members WHERE customer_id = $1
         UNION SELECT user_id::text FROM customer_roles WHERE tenant_id = $1 AND role = 'customer_admin') x`, [sid]);
    const everyone = new Set(rows.map(r => r.id));
    const to = b.to === 'all' ? [...everyone].filter(id => id !== a.userId)
      : Array.isArray(b.to) ? [...new Set(b.to.filter((x: unknown): x is string => typeof x === 'string' && UUID_RE.test(x) && everyone.has(x)))] as string[] : [];
    if (!to.length) return NextResponse.json({ error: 'Choose who to send it to' }, { status: 400 });
    if (to.length > 2000) return NextResponse.json({ error: 'Too many people at once' }, { status: 400 });
    if (tooMany(`staff:${a.userId}`, 10)) return NextResponse.json({ error: 'You’ve sent a lot of new messages in the last hour: try again later' }, { status: 429 });
    const subject = readSubject(b.subject, `From the ${INBOX_NAME[inbox]}`);
    const out: { threadId: string; channels: string[] }[] = [];
    for (const memberId of to) {
      const threadId = await startThread(sid, inbox, { memberId }, subject, body, { role: 'staff', authorId: a.userId });
      const r = await staffSend(sid, threadId, a.userId, body);
      out.push({ threadId, channels: r.channels });
    }
    return NextResponse.json({ sent: out.length, unreachable: out.filter(o => !o.channels.length).length, threadId: out.length === 1 ? out[0].threadId : null }, { status: 201 });
  }

  if (tooMany(`member:${a.userId}`, 20)) return NextResponse.json({ error: 'You’ve sent a lot of messages in the last hour: try again later' }, { status: 429 });
  let titleId: string | null = null, subjectDefault = `Message for the ${INBOX_NAME[inbox]}`;
  if (inbox === 'library' && typeof b.titleId === 'string' && UUID_RE.test(b.titleId)) {
    const { rows: [t] } = await pool.query('SELECT id FROM library_titles WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [b.titleId, sid]);
    if (t) { titleId = t.id; subjectDefault = 'About a book'; }
  }
  const threadId = await startThread(sid, inbox, { memberId: a.userId }, readSubject(b.subject, subjectDefault), body, { role: 'member', authorId: a.userId, titleId });
  return NextResponse.json({ threadId }, { status: 201 });
}

export const POST = lockSafe(handlePOST);
