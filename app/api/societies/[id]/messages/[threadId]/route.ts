import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { lockSafe } from '@/lib/lockSafe';
import { memberReply, msgAccess, readBody, staffSend, threadDetail, tooMany } from '@/lib/messages';

type Params = { params: Promise<{ id: string; threadId: string }> };

// GET — one conversation (its team, or the member it's with). Opening it marks it read.
export async function GET(req: NextRequest, { params }: Params) {
  const { id, threadId } = await params;
  const a = await msgAccess(req, id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const d = await threadDetail(a.societyId, threadId, { userId: a.userId, staffInboxes: a.inboxes });
  return d ? NextResponse.json(d, { headers: { 'Cache-Control': 'no-store' } }) : NextResponse.json({ error: 'Not found' }, { status: 404 });
}

// POST { body } — reply: the team (sent to them by email and/or notification), or the member.
async function handlePOST(req: NextRequest, { params }: Params) {
  const { id, threadId } = await params;
  const a = await msgAccess(req, id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const d = await threadDetail(a.societyId, threadId, { userId: a.userId, staffInboxes: a.inboxes });
  if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = readBody((await req.json().catch(() => ({}))).body);
  if (!body) return NextResponse.json({ error: 'Write a message' }, { status: 400 });
  if (tooMany(`reply:${a.userId}`, 60)) return NextResponse.json({ error: 'You’ve sent a lot of messages in the last hour: try again later' }, { status: 429 });
  if (d.asStaff) {
    const r = await staffSend(a.societyId, threadId, a.userId, body);
    return NextResponse.json({ ok: true, ...r }, { status: 201 });
  }
  await memberReply(a.societyId, threadId, a.userId, body);
  return NextResponse.json({ ok: true }, { status: 201 });
}

// PATCH { archived: boolean } | { unread: true } — the team.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, threadId } = await params;
  const a = await msgAccess(req, id);
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { rows: [t] } = await pool.query('SELECT inbox FROM society_threads WHERE id = $1 AND customer_id = $2', [threadId, a.societyId]).catch(() => ({ rows: [] }));
  if (!t || !a.inboxes.includes(t.inbox)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.archived === 'boolean') await pool.query('UPDATE society_threads SET archived = $2 WHERE id = $1', [threadId, b.archived]);
  if (b.unread === true) await pool.query('UPDATE society_threads SET unread_staff = true WHERE id = $1', [threadId]);
  return NextResponse.json({ ok: true });
}

export const POST = lockSafe(handlePOST);
export const PATCH = lockSafe(handlePATCH);
