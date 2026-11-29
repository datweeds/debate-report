import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { isSocietyModerator } from '@/lib/roles';
import { saveSocietyImage } from '@/lib/societyImage';
import { stockHit, fetchStockFile } from '@/lib/stockImages';
import pool from '@/lib/db';

// POST { id } — use a Pixabay picture as the Society's image: downloaded to our server
// (Pixabay doesn't allow permanent hotlinking), screened like an upload, credited on About.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(req);
  const societyId = parseInt((await params).id, 10);
  if (isNaN(societyId) || !await isSocietyModerator(session, societyId)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const { id } = await req.json().catch(() => ({}));
  const hit = Number(id) > 0 ? await stockHit(Number(id)) : null;
  if (!hit) return NextResponse.json({ error: 'That picture isn’t available any more: search again' }, { status: 404 });
  const file = await fetchStockFile(hit.large, 5 * 1024 * 1024);
  if (!file) return NextResponse.json({ error: 'Couldn’t fetch that picture: try another' }, { status: 502 });
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const result = await saveSocietyImage(societyId, new File([new Uint8Array(file.bytes)], `pixabay-${hit.id}.${ext}`, { type: file.type }), session?.sub ?? null);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  await pool.query('UPDATE customers SET hero_image_credit = $2 WHERE id = $1',
    [societyId, JSON.stringify({ source: 'Pixabay', user: hit.user.slice(0, 100), url: hit.pageURL })]);
  return NextResponse.json({ imagePath: result.imagePath });
}
