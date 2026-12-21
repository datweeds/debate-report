// Shared by the Library's API routes. Server-only.
import { NextRequest, NextResponse } from 'next/server';
import { libraryAccess, type LibAccess } from './server';

export type Need = 'read' | 'member' | 'librarian' | 'admin';

/** The caller's access to this Society's library, if it meets `need`; else the response to send. */
export async function guard(req: NextRequest, rawId: string, need: Need): Promise<{ a: LibAccess } | { res: NextResponse }> {
  const a = await libraryAccess(req, rawId);
  if (!a) return { res: NextResponse.json({ error: 'Not found' }, { status: 404 }) };
  const ok = need === 'read' || (need === 'member' && !a.readOnly) || (need === 'librarian' && a.isLibrarian) || (need === 'admin' && a.isAdmin);
  if (!ok) {
    const what = need === 'admin' ? 'Only Society Admins can do that' : need === 'librarian' ? 'Only librarians can do that' : 'Only members can do that';
    return { res: NextResponse.json({ error: what }, { status: 403 }) };
  }
  return { a };
}

export const fail = (r: { status: number; error: string }) => NextResponse.json({ error: r.error }, { status: r.status });
