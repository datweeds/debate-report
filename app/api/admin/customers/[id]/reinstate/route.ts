import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { reinstateSociety } from '@/lib/societyDeletion';

type Params = { params: Promise<{ id: string }> };

// POST — Sys Admins: bring a Society back from the 30-day deletion hold, open as before.
export async function POST(req: NextRequest, { params }: Params) {
  const session = await getSessionFromRequest(req);
  if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = parseInt((await params).id, 10);
  if (isNaN(id)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!await reinstateSociety(id, session.sub)) {
    return NextResponse.json({ error: 'This Society isn’t waiting to be deleted (or has already been erased)' }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
