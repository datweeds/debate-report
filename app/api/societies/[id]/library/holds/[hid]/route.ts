import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { fail, guard } from '@/lib/library/http';
import { changeHold } from '@/lib/library/server';

type Params = { params: Promise<{ id: string; hid: string }> };

// PATCH { action: 'cancel' } (the member, or a librarian) | { action: 'ready' } (librarians: set a copy aside).
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, hid } = await params;
  const g = await guard(req, id, 'member');
  if ('res' in g) return g.res;
  const b = await req.json().catch(() => ({}));
  const r = await changeHold(g.a, hid, b.action);
  return r.ok ? NextResponse.json(r) : fail(r);
}

export const PATCH = lockSafe(handlePATCH);
