import { NextRequest, NextResponse } from 'next/server';
import { holidayCountries, holidaysBetween, parseRegion } from '@/lib/holidays';

// Public holidays for the calendar. No sign-in needed: it's the same for everyone.
//   GET /api/holidays?countries=1                                 -> the countries and their regions
//   GET /api/holidays?region=GB-SCT&from=2027-01-01&to=2027-02-07 -> the holidays on those dates
// &observances=1 adds days like Mother's Day; Easter Sunday is always included.

const CACHE = { 'Cache-Control': 'public, max-age=86400' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  if (q.get('countries')) return NextResponse.json({ countries: holidayCountries() }, { headers: CACHE });
  const where = parseRegion(q.get('region'));
  const from = q.get('from') ?? '', to = q.get('to') ?? '';
  if (!where || !DAY.test(from) || !DAY.test(to) || from > to) return NextResponse.json({ error: 'Choose a country and dates' }, { status: 400 });
  if (Number(to.slice(0, 4)) - Number(from.slice(0, 4)) > 2) return NextResponse.json({ error: 'At most three years at a time' }, { status: 400 });
  return NextResponse.json({ holidays: holidaysBetween(where, from, to, q.get('observances') === '1') }, { headers: CACHE });
}
