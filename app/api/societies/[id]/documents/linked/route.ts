import { NextRequest, NextResponse } from 'next/server';
import { societyContentAccess } from '@/lib/societies';
import { linkedFind, linkedListing } from '@/lib/societyLinks';

type Params = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

// GET — what linked Societies have pushed to this one, for its members to read:
// each sender's folders and documents, or (?owner=&folder=) one folder inside a pushed folder.
// Each document carries the sending Society's tags on it.
export async function GET(req: NextRequest, { params }: Params) {
  const a = await societyContentAccess(req, (await params).id);
  if (!a || a.publicOnly || !(a.isMember || a.isGuest)) return NextResponse.json({ senders: [] });
  // ?find=1&q=<words>&tag=<name>&tag=<name>: search everything pushed here
  if (req.nextUrl.searchParams.get('find') === '1') {
    const sp = req.nextUrl.searchParams;
    return NextResponse.json(await linkedFind(a.societyId, sp.get('q') ?? '', sp.getAll('tag').map(t => t.slice(0, 100))));
  }
  const folder = req.nextUrl.searchParams.get('folder');
  const owner = Number(req.nextUrl.searchParams.get('owner'));
  if (folder && (!UUID.test(folder) || !Number.isInteger(owner))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const r = await linkedListing(a.societyId, folder ? owner : null, folder);
  if ('missing' in r) return NextResponse.json({ error: 'That folder isn’t shared with this Society any more.' }, { status: 404 });
  const res = NextResponse.json(r);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
