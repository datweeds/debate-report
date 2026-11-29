import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { ageCheckSettings, saveAgeCheckSettings } from '@/lib/ageCheck/settings';
import { PROVIDERS } from '@/lib/ageCheck/providers';
import { TRUST_DIR, trustedIssuers, forgetTrustCache } from '@/lib/ageCheck/trust';

// GET/PATCH — age check settings (Sys Admin): on/off, wallet, the face-check
// provider and challenge ages; and the trusted wallet issuers found on the server.
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  forgetTrustCache();
  return NextResponse.json({
    settings: await ageCheckSettings(),
    providers: [{ id: 'none', label: 'None', ready: true }, ...PROVIDERS.map(p => ({ id: p.id, label: p.label, ready: p.ready() }))],
    trust: { dir: TRUST_DIR, issuers: trustedIssuers().map(t => ({ subject: t.subject, file: t.file, validTo: t.validTo })) },
  });
}
export async function PATCH(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (body?.enabled === true) {
    // Switching on needs a real way to check: wallet proofs with trusted issuers, or a configured face-check provider
    const cur = await ageCheckSettings();
    const wallet = (typeof body.wallet === 'boolean' ? body.wallet : cur.wallet) && trustedIssuers().length > 0;
    const faceId = typeof body.faceProvider === 'string' ? body.faceProvider : cur.faceProvider;
    const face = PROVIDERS.find(p => p.id === faceId && p.id !== 'test')?.ready() ?? false;
    if (!wallet && !face) return NextResponse.json({
      error: 'Add trusted wallet issuers or configure a face-check provider first, then update the Privacy Policy, Terms and age-check guide before switching checks on.',
    }, { status: 409 });
  }
  return NextResponse.json({ settings: await saveAgeCheckSettings(body, s.sub) });
}
