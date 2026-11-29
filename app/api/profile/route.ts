import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSession, createToken, sessionCookie } from '@/lib/auth';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const { rows } = await pool.query(
    `SELECT u.id, u.user_handle, u.user_full_name, u.user_bio, u.bio_public,
            u.email, u.email_verified_at, u.newsletter, u.user_tier,
            COALESCE(
              json_agg(
                json_build_object(
                  'id',           p.id,
                  'deviceType',   p.device_type,
                  'backedUp',     p.backed_up,
                  'transports',   p.transports,
                  'createdAt',    p.created_at,
                  'lastUsedAt',   p.last_used_at
                ) ORDER BY p.created_at
              ) FILTER (WHERE p.id IS NOT NULL),
              '[]'
            ) AS passkeys
     FROM users u
     LEFT JOIN passkeys p ON p.user_id = u.id
     WHERE u.id = $1
     GROUP BY u.id`,
    [session.sub]
  );

  if (!rows.length) return NextResponse.json({ error: 'User not found' }, { status: 404 });
  return NextResponse.json(rows[0], { headers: { 'Cache-Control': 'no-store' } });   // always the latest, on every device
}

export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const body = await req.json();
  const { displayName, bio, bioPublic, email, newsletter, userHandle } = body;

  // ── Username change ───────────────────────────────────────────
  if (userHandle !== undefined) {
    const handle = userHandle.trim();
    if (handle.length < 3) {
      return NextResponse.json({ error: 'Username must be at least 3 characters' }, { status: 400 });
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(handle)) {
      return NextResponse.json({ error: 'Username may only contain letters, numbers, _ and -' }, { status: 400 });
    }
    const taken = await pool.query(
      `SELECT id FROM users WHERE user_handle = $1 AND id != $2`,
      [handle, session.sub]
    );
    if (taken.rows.length > 0) {
      return NextResponse.json({ error: 'That username is already taken' }, { status: 409 });
    }
    await pool.query(
      `UPDATE users SET user_handle = $1, updated_at = NOW() WHERE id = $2`,
      [handle, session.sub]
    );
    // Reissue session JWT so the header shows the new handle immediately
    const newToken = await createToken({
      sub:        session.sub,
      handle,
      isSysAdmin:    session.isSysAdmin,
      isScotparlMod: session.isScotparlMod ?? false,
      tier:          session.tier,
      plan:          session.plan ?? 'free',
      customerAdminTenants: session.customerAdminTenants ?? [],
      topicOwnerTenants:    session.topicOwnerTenants ?? [],
    });
    const res = NextResponse.json({ ok: true, userHandle: handle });
    res.cookies.set(sessionCookie(newToken));
    return res;
  }

  // ── Profile fields ────────────────────────────────────────────
  if (bio !== undefined && bio.trim().length > 200) {
    return NextResponse.json({ error: 'Bio must be 200 characters or fewer' }, { status: 400 });
  }
  if (email !== undefined && email.trim()) {
    const existing = await pool.query(
      `SELECT id FROM users WHERE email = $1 AND id != $2`,
      [email.trim(), session.sub]
    );
    if (existing.rows.length > 0) {
      return NextResponse.json({ error: 'Email already in use by another account' }, { status: 409 });
    }
  }

  // Change only the fields this save sent: the profile page saves its parts
  // separately (name and bio, email and newsletter), and a field left out stays as it is
  const sets: string[] = [], values: unknown[] = [];
  const set = (col: string, v: unknown) => { values.push(v); sets.push(`${col} = $${values.length}`); };
  if (typeof displayName === 'string' && displayName.trim()) set('user_full_name', displayName.trim());
  if (typeof bio === 'string') set('user_bio', bio.trim() || null);
  if (typeof bioPublic === 'boolean') set('bio_public', bioPublic);
  if (typeof email === 'string') set('email', email.trim() || null);
  if (typeof newsletter === 'boolean') set('newsletter', newsletter);
  const { rows: [before] } = await pool.query('SELECT lower(email) AS e FROM users WHERE id = $1', [session.sub]);
  if (sets.length) {
    values.push(session.sub);
    await pool.query(`UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length}`, values);
  }
  // A new email address is confirmed by an emailed link
  if (typeof email === 'string' && email.trim() && email.trim().toLowerCase() !== (before?.e ?? '')) {
    const { accountEmailChanged } = await import('@/lib/adminObligations');
    void accountEmailChanged(session.sub);
  }

  return NextResponse.json({ ok: true });
}
