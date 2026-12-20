import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { countHomeVisit, setTipState, tipState, tipsFor } from '@/lib/tips';

// GET — the signed-in member's Top tips and their state:
//   { tips, seen, off, enabled }  enabled = not switched off and some tip not yet seen.
// POST { off?: boolean, seen?: tipId, reset?: boolean } — switch tips off or on, mark a
// tip seen, or start again from the first. Signed-out visitors get no tips.
// POST { visit: true } — count a visit to Home; answers { show } (true every few visits).
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s) return NextResponse.json({ tips: [], seen: [], off: true, enabled: false });
  const [tips, st] = await Promise.all([tipsFor(s.sub, s.tier), tipState(s.sub)]);
  const seen = st.seen.filter(id => tips.some(t => t.id === id));
  const enabled = !st.off && tips.some(t => !seen.includes(t.id));
  return NextResponse.json({ tips, seen, off: st.off, enabled });
}

export async function POST(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (b.visit === true) return NextResponse.json({ show: await countHomeVisit(s.sub) });
  const patch: { off?: boolean; seen?: number; reset?: boolean } = {};
  if (typeof b.off === 'boolean') patch.off = b.off;
  if (Number.isInteger(b.seen) && b.seen > 0) patch.seen = b.seen;
  if (b.reset === true) patch.reset = true;
  await setTipState(s.sub, patch);
  return NextResponse.json({ ok: true });
}
