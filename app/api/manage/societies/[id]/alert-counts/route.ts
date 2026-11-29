import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';
import { isSocietyModerator } from '@/lib/roles';

export const dynamic = 'force-dynamic';

// GET — what's waiting for this Society's Admins in Alert Review: reports and scanner
// alerts, appeals, and open statement flags (the same rows the review page lists).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = parseInt((await params).id, 10);
  if (isNaN(id) || !await isSocietyModerator(await getSessionFromRequest(req), id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const [{ rows: [a] }, { rows: [f] }] = await Promise.all([
    pool.query(
      `SELECT count(*) FILTER (WHERE ca.status = 'pending')::int AS alerts,
              count(*) FILTER (WHERE ca.status = 'masked' AND ca.appeal_status = 'sent')::int AS appeals,
              min(ca.created_at) FILTER (WHERE ca.status = 'pending') AS oldest
       FROM content_alerts ca LEFT JOIN statements r ON r.id = ca.resolution_id
       WHERE ca.report_route IS DISTINCT FROM 'platform' AND COALESCE(ca.customer_id, r.customer_id) = $1`, [id]),
    pool.query(
      `SELECT count(*)::int AS flags, min(sf.created_at) AS oldest FROM stat_flags sf
       LEFT JOIN statements s ON s.id = sf.stat_id
       LEFT JOIN statements res ON res.id = s.resolution_id
       WHERE sf.resolved_at IS NULL AND COALESCE(res.customer_id, s.customer_id) = $1`, [id]),
  ]);
  const oldest = [a.oldest, f.oldest].filter(Boolean).map(d => new Date(d).getTime());
  return NextResponse.json({
    alerts: a.alerts, appeals: a.appeals, flags: f.flags,
    oldest: oldest.length ? new Date(Math.min(...oldest)).toISOString() : null,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
