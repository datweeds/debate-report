import { NextRequest, NextResponse } from 'next/server';
import { societyContentAccess } from '@/lib/societies';
import { linkedListing } from '@/lib/societyLinks';

type Params = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

// GET — what linked Societies have pushed to this one, for its members to read:
// each sender's folders and documents, or (?owner=&folder=) one folder inside a pushed folder.
export async function GET(req: NextRequest, { params }: Params) {
  const a = await societyContentAccess(req, (await params).id);
  if (!a || a.publicOnly || !(a.isMember || a.isGuest)) return NextResponse.json({ senders: [] });
  const folder = req.nextUrl.searchParams.get('folder');
  const owner = Number(req.nextUrl.searchParams.get('owner'));
  if (folder && (!UUID.test(folder) || !Number.isInteger(owner))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const r = await linkedListing(a.societyId, folder ? owner : null, folder);
  if ('missing' in r) return NextResponse.json({ error: 'That folder isn’t shared with this Society any more.' }, { status: 404 });
  const res = NextResponse.json(r);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
