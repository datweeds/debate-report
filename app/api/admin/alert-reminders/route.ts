import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { getSetting, setSetting } from '@/lib/siteSettings';

// GET/PATCH { on } — whether unanswered alerts are reminded and escalated by email (Sys Admin).
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ on: await getSetting<boolean>('alert_reminders', false) });
}
export async function PATCH(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { on } = await req.json().catch(() => ({}));
  await setSetting('alert_reminders', on === true, s.sub);
  return NextResponse.json({ on: on === true });
}
