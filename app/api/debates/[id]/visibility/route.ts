import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSession } from '@/lib/auth';
import { canSetDebateVisibility } from '@/lib/roles';
import { reencryptDebate } from '@/lib/debateCrypto';
import { isUnlocked } from '@/lib/masterKey';

type Params = { params: Promise<{ id: string }> };

// 'public': anyone, signed in or not; 'signed_in': anyone signed in (stored as public, not open to visitors)
const VALID = new Set(['public', 'signed_in', 'apply', 'invite']);

// Only a debate's Society Admin or SysAdmin may set its visibility — not
// topic-owners, not the debate's creator (narrower than canManageDebates).
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const { id } = await params;
  const { visibility } = await req.json();
  if (!VALID.has(visibility)) {
    return NextResponse.json({ error: 'Invalid visibility' }, { status: 400 });
  }

  const { rows: [debate] } = await pool.query(
    `SELECT s.customer_id, c.is_public AS society_is_public, c.is_demo
     FROM statements s
     LEFT JOIN customers c ON c.id = s.customer_id
     WHERE s.id = $1 AND s.stat_type = 'resolution'`,
    [id]
  );
  if (!debate) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (debate.customer_id == null || !(await canSetDebateVisibility(session, debate.customer_id))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // The demo Society's debates are all public
  if (debate.is_demo && visibility !== 'public') {
    return NextResponse.json({ error: 'Debates in the demo Society are always public' }, { status: 400 });
  }

  // A debate in a private Society can never be made Public.
  if ((visibility === 'public' || visibility === 'signed_in') && !debate.society_is_public) {
    return NextResponse.json({ error: 'Debates in a private Society cannot be set to Public' }, { status: 400 });
  }

  // Public ↔ Apply/Invite changes whether the debate is stored encrypted
  if (!isUnlocked()) return NextResponse.json({ error: 'Visibility can’t be changed while private content is locked. Please try again later.' }, { status: 503 });
  await pool.query(`UPDATE statements SET debate_visibility = $1, visitor_visible = $3 WHERE id = $2`,
    [visibility === 'signed_in' ? 'public' : visibility, id, visibility === 'public']);
  const changed = await reencryptDebate(id);
  if (changed) console.log(`[privacy] debate ${id} now ${visibility}: ${changed} items re-encrypted`);
  return NextResponse.json({ ok: true });
}
