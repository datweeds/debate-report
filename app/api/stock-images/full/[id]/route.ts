import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { stockHit, fetchStockFile } from '@/lib/stockImages';

// A chosen picture at full size, fetched by our server, for forms that upload the image
// themselves when saved (debates): the browser never contacts Pixabay, and the upload
// is screened and stored like any other.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await getSessionFromRequest(req)) return new NextResponse(null, { status: 401 });
  const id = parseInt((await params).id, 10);
  const hit = id > 0 ? await stockHit(id) : null;
  const file = hit ? await fetchStockFile(hit.large, 5 * 1024 * 1024) : null;
  if (!file) return NextResponse.json({ error: 'Couldn’t fetch that picture: try another' }, { status: 404 });
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: { 'Content-Type': file.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
