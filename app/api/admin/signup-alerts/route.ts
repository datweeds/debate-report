import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { pushToUser } from '@/lib/push';
import { setSetting } from '@/lib/siteSettings';
import { SIGNUP_ALERTS_KEY, signupAlertsOn } from '@/lib/signupAlerts';

// Sys Admin: push alerts when someone registers (proxy.ts already limits /api/admin to Sys Admins).
//   GET  -> { on, devices }: the setting, and how many of this admin's devices get notifications
//   POST { on: boolean }  -> switch it on or off, for every Sys Admin
//   POST { test: true }   -> send a sample alert to this admin's devices

export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id = $1', [s.sub]);
  return NextResponse.json({ on: await signupAlertsOn(), devices: n });
}

export async function POST(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  if (b.test === true) {
    const sent = await pushToUser(s.sub, {
      title: 'New account on new.vote', body: 'Test: this is how a new registration will look.', url: '/admin?tab=users', tag: 'signup-test',
    });
    return NextResponse.json({ sent });
  }
  if (typeof b.on !== 'boolean') return NextResponse.json({ error: 'Say on or off' }, { status: 400 });
  await setSetting(SIGNUP_ALERTS_KEY, b.on, s.sub);
  return NextResponse.json({ on: b.on });
}
