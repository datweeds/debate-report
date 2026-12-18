import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSessionFromRequest } from '@/lib/auth';

// GET ?days=30 — page visits for the System Admin: daily totals, pages and sources.
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const days = Math.min(Math.max(Number(req.nextUrl.searchParams.get('days')) || 30, 1), 400);
  const since = `current_date - ${days - 1}`;
  const [daily, pages, sources] = await Promise.all([
    pool.query(`SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE(v.views, 0)::int AS views, COALESCE(v.visitors, 0)::int AS visitors,
                       COALESCE(v.signed_in_views, 0)::int AS signed_in
                FROM generate_series(${since}, current_date, interval '1 day') d
                LEFT JOIN page_visits_daily v ON v.day = d::date AND v.path = '*' ORDER BY d`),
    pool.query(`SELECT path, SUM(views)::int AS views, SUM(visitors)::int AS visitors, SUM(signed_in_views)::int AS signed_in
                FROM page_visits_daily WHERE day >= ${since} AND path <> '*' GROUP BY path ORDER BY 2 DESC LIMIT 200`),
    pool.query(`SELECT source, SUM(visitors)::int AS visitors FROM visit_sources_daily WHERE day >= ${since}
                GROUP BY source ORDER BY 2 DESC LIMIT 30`),
  ]);
  return NextResponse.json({ days, daily: daily.rows, pages: pages.rows, sources: sources.rows });
}
