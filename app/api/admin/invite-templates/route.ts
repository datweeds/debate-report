import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { setSetting } from '@/lib/siteSettings';
import { DEFAULT_TEMPLATES, inviteTemplates } from '@/lib/guestInvites';

// GET/PATCH { personal?, shared?, subject? } — the site's invitation templates (Sys Admin).
// Placeholders: {recipient} {society} {inviter} {message} {link} {expires}
export async function GET(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ templates: await inviteTemplates(), defaults: DEFAULT_TEMPLATES });
}
export async function PATCH(req: NextRequest) {
  const s = await getSessionFromRequest(req);
  if (!s?.isSysAdmin) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const cur = await inviteTemplates();
  const pick = (k: keyof typeof DEFAULT_TEMPLATES, max: number) => typeof b[k] === 'string' && b[k].trim() ? b[k].slice(0, max) : cur[k];
  const next = { personal: pick('personal', 4000), shared: pick('shared', 4000), subject: pick('subject', 200) };
  if (!next.personal.includes('{link}') || !next.shared.includes('{link}')) return NextResponse.json({ error: 'Each template needs {link}' }, { status: 400 });
  await setSetting('invite_templates', next, s.sub);
  return NextResponse.json({ templates: next });
}
