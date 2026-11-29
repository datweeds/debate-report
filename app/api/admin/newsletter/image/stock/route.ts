import { NextRequest, NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import crypto from 'crypto';
import path from 'path';
import { getSessionFromRequest } from '@/lib/auth';
import { screenImageUpload } from '@/lib/imageScan';
import { stockHit, fetchStockFile } from '@/lib/stockImages';

// POST { id } — a Pixabay picture for a newsletter topic: downloaded to our server
// (Pixabay doesn't allow permanent hotlinking, and emails link to the picture),
// screened like an upload. Returns the path and the credit to show under it. Sys Admin only.
const dir = path.join(process.cwd(), 'public', 'uploads', 'newsletter');

export async function POST(req: NextRequest) {
  const session = await getSessionFromRequest(req);
  if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await req.json().catch(() => ({}));
  const hit = Number(id) > 0 ? await stockHit(Number(id)) : null;
  if (!hit) return NextResponse.json({ error: 'That picture isn’t available any more: search again' }, { status: 404 });
  const file = await fetchStockFile(hit.large, 5 * 1024 * 1024);
  if (!file) return NextResponse.json({ error: 'Couldn’t fetch that picture: try another' }, { status: 502 });
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const screen = await screenImageUpload({ bytes: file.bytes, mime: file.type, fileName: `pixabay-${hit.id}.${ext}`, userId: session.sub, societyId: null, where: 'newsletter image' });
  if (!screen.ok) return NextResponse.json({ error: screen.error }, { status: 422 });
  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), file.bytes);
  return NextResponse.json({
    imagePath: `/uploads/newsletter/${name}`,
    credit: { source: 'Pixabay', user: hit.user.slice(0, 100), url: hit.pageURL },
  });
}
