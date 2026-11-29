import { NextRequest, NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { stockHit, fetchStockFile } from '@/lib/stockImages';

// A search result's preview, fetched by our server so the browser never contacts Pixabay.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await getSessionFromRequest(req)) return new NextResponse(null, { status: 401 });
  const id = parseInt((await params).id, 10);
  const hit = id > 0 ? await stockHit(id) : null;
  const file = hit ? await fetchStockFile(hit.preview, 2 * 1024 * 1024) : null;
  if (!file) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: { 'Content-Type': file.type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
  });
}
