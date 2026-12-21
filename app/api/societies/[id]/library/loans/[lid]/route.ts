import { NextRequest, NextResponse } from 'next/server';
import { lockSafe } from '@/lib/lockSafe';
import { fail, guard } from '@/lib/library/http';
import { contactBorrower, renewLoan, returnLoan, setDue } from '@/lib/library/server';

type Params = { params: Promise<{ id: string; lid: string }> };

// PATCH { action: 'return' } | { action: 'renew', override? } | { action: 'due', dueOn } | { action: 'contact', message } — librarians.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, lid } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  const b = await req.json().catch(() => ({}));
  const r = b.action === 'return' ? await returnLoan(g.a, lid)
    : b.action === 'renew' ? await renewLoan(g.a, lid, b.override === true)
    : b.action === 'due' ? await setDue(g.a, lid, b.dueOn)
    : b.action === 'contact' ? await contactBorrower(g.a, lid, b.message)
    : { ok: false as const, status: 400, error: 'That wasn’t understood' };
  return r.ok ? NextResponse.json(r) : fail(r);
}

export const PATCH = lockSafe(handlePATCH);
