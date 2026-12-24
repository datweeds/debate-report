import { NextRequest, NextResponse } from 'next/server';
import { videoAccess } from '@/lib/video/studio';

type Params = { params: Promise<{ id: string }> };

// GET — whether the caller can make videos here (for the Chamber's "Create video" button).
export async function GET(req: NextRequest, { params }: Params) {
  const a = await videoAccess(req, (await params).id);
  return NextResponse.json({ can: !!a?.isAdmin });
}
