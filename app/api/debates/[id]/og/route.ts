import { NextRequest, NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import sharp from 'sharp';
import { shareableDebate } from '@/lib/debateShare';

type Params = { params: Promise<{ id: string }> };

// A debate's picture for link previews: 1200 × 630 JPEG, the size and format every site and app
// shows. Only for debates anyone may read without logging in (as the preview tags themselves).
export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const d = await shareableDebate(id);
  if (!d?.imageFile) return new NextResponse('Not found', { status: 404 });
  try {
    const jpeg = await sharp(await readFile(d.imageFile)).rotate()
      .resize(1200, 630, { fit: 'cover', position: 'attention' })
      .flatten({ background: '#080d1a' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    return new NextResponse(new Uint8Array(jpeg), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' },
    });
  } catch (err) {
    console.error('Debate preview image error:', err);
    return new NextResponse('Not found', { status: 404 });
  }
}
