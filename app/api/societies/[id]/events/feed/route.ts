import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { societyContentAccess } from '@/lib/societies';
import { sealedSection } from '@/lib/sealed/server';
import { createFeed, deleteFeed, feedInfo, feedUrl } from '@/lib/calendarFeeds';

type Params = { params: Promise<{ id: string }> };

// This member's calendar link for the Society's events.
//   GET    -> { allowed, sealed, canModerate, link: { createdAt, lastUsedAt } | null }
//   POST   { agree: true } -> { url }: a new link (replacing any old one), shown once
//   DELETE -> turns their link off

async function ctx(req: NextRequest, params: Params['params']) {
  const a = await societyContentAccess(req, (await params).id);
  if (!a?.session || !a.isMember || a.isGuest || a.breakGlass) return null;
  const { rows: [c] } = await pool.query('SELECT allow_calendar_feeds FROM customers WHERE id = $1', [a.societyId]);
  return { a, allowed: !!c?.allow_calendar_feeds, sealed: !!await sealedSection(a.societyId, 'calendar') };
}

export async function GET(req: NextRequest, { params }: Params) {
  const c = await ctx(req, params);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({
    allowed: c.allowed, sealed: c.sealed, canModerate: c.a.canModerate,
    link: await feedInfo(c.a.societyId, c.a.session!.sub),
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const c = await ctx(req, params);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!c.allowed) return NextResponse.json({ error: 'This Society’s admins haven’t turned on calendar links' }, { status: 403 });
  if (c.sealed) return NextResponse.json({ error: 'This calendar is sealed, so it can’t be shared with calendar apps' }, { status: 409 });
  const body = await req.json().catch(() => ({}));
  if (body.agree !== true) return NextResponse.json({ error: 'Please agree to keep the link private first' }, { status: 400 });
  const raw = await createFeed(c.a.societyId, c.a.session!.sub);
  return NextResponse.json({ url: feedUrl(raw) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const c = await ctx(req, params);
  if (!c) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await deleteFeed(c.a.societyId, c.a.session!.sub);
  return NextResponse.json({ ok: true });
}
