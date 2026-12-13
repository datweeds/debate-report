import { NextRequest, NextResponse } from 'next/server';
import { feedCalendar } from '@/lib/calendarFeeds';

type Params = { params: Promise<{ file: string }> };

// GET /api/cal/<secret>.ics: a member's calendar link, fetched by their calendar app (no sign-in).
// A link that doesn't work gets the same plain 404 however it failed.
export async function GET(_req: NextRequest, { params }: Params) {
  const file = (await params).file;
  const body = file.endsWith('.ics') ? await feedCalendar(file.slice(0, -4)) : null;
  if (!body) return new NextResponse('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="new.vote.ics"',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
