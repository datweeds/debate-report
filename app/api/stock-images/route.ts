import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { searchStock, stockEnabled, searchAllowed } from '@/lib/stockImages';

export const dynamic = 'force-dynamic';

// GET ?q=<name and tagline, or the person's own words>&page=1 — ten free pictures (Pixabay).
// For people setting up or managing a Society, so signed-in only.
export async function GET(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session) return NextResponse.json({ error: 'Sign in to search for pictures' }, { status: 401 });
  if (!stockEnabled()) return NextResponse.json({ error: 'Picture search isn’t set up on this server' }, { status: 503 });
  if (!searchAllowed(session.sub)) return NextResponse.json({ error: 'That’s a lot of searches: try again in a few minutes' }, { status: 429 });
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 400);
  const page = Math.min(Math.max(parseInt(req.nextUrl.searchParams.get('page') ?? '1', 10) || 1, 1), 50);
  try {
    return NextResponse.json(await searchStock(q, page), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
