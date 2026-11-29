import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { hasAgreed, OBLIGATIONS, OBLIGATIONS_VERSION, recordAgreement } from '@/lib/adminObligations';

// GET — the Society Admin obligations, and whether you've agreed this version. POST — agree.
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  return NextResponse.json({ version: OBLIGATIONS_VERSION, obligations: OBLIGATIONS, agreed: await hasAgreed(s.sub) });
}
export async function POST(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  await recordAgreement(s.sub);
  return NextResponse.json({ agreed: true });
}
