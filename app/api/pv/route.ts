import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { clientIp } from '@/lib/clientIp';
import { countVisit, isBot, pagePattern, sourceOf } from '@/lib/visits';

// POST { p: path, r?: referrer, u?: utm_source } — count a page view, without cookies
// (lib/visits.ts). Sys Admin accounts aren't counted. Always answers 204.
export async function POST(req: NextRequest) {
  const none = new NextResponse(null, { status: 204 });
  try {
    const ua = req.headers.get('user-agent') ?? '';
    if (isBot(ua)) return none;
    const b = await req.json().catch(() => null);
    const path = await pagePattern(b?.p);
    if (!path) return none;
    const s = await getSessionFromRequest(req).catch(() => null);
    if (s?.isSysAdmin) return none;
    await countVisit({ path, ip: clientIp(req.headers), ua, signedIn: !!s, source: sourceOf(b?.r, b?.u, req.nextUrl.hostname) });
  } catch (e) {
    console.error('page visit', e);
  }
  return none;
}
