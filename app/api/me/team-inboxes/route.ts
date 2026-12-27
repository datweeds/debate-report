import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { getSession } from '@/lib/auth';

// GET — the Societies where the logged-in user is on a messaging team (Society Admins, or the
// librarians while the Library is switched on), each with its unread team conversations. For the
// menu's Messages link; the Messages page and its API check access again.
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ societies: [] });
  const { rows } = await pool.query(
    `WITH teams AS (
       SELECT cr.tenant_id AS sid, i AS inbox FROM customer_roles cr, unnest(ARRAY['admins', 'library']) i
       WHERE cr.user_id = $1 AND cr.role = 'customer_admin'
       UNION
       SELECT ll.customer_id, 'library' FROM library_librarians ll WHERE ll.user_id::text = $1::text
     ), mine AS (
       SELECT t.sid, array_agg(DISTINCT t.inbox) AS inboxes FROM teams t JOIN customers c ON c.id = t.sid
       WHERE t.inbox <> 'library' OR 'library' = ANY(COALESCE(c.enabled_extensions, '{}'))
       GROUP BY t.sid
     )
     SELECT c.id, c.name, c.subdomain AS slug,
       (SELECT count(*)::int FROM society_threads th
        WHERE th.customer_id = c.id AND th.unread_staff AND NOT th.archived AND th.inbox = ANY(m.inboxes)) AS unread
     FROM mine m JOIN customers c ON c.id = m.sid ORDER BY c.name`,
    [session.sub],
  );
  return NextResponse.json({ societies: rows }, { headers: { 'Cache-Control': 'no-store' } });
}
