import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { societyContentAccess } from '@/lib/societies';
import { sealText } from '@/lib/societyCrypto';
import { lockSafe } from '@/lib/lockSafe';
import { readColor, readName, UUID_RE } from '@/lib/tasks';
import { eventTags } from '@/lib/eventTags';

type Params = { params: Promise<{ id: string; tagId: string }> };

async function managed(req: NextRequest, params: Params['params']) {
  const { id, tagId } = await params;
  const a = await societyContentAccess(req, id);
  if (!a) return { error: 'Not found', status: 404 };
  if (!a.canModerate) return { error: 'Only Society Admins can change the event tags', status: 403 };
  if (!UUID_RE.test(tagId)) return { error: 'Not found', status: 404 };
  const { rows } = await pool.query('SELECT 1 FROM society_event_tags WHERE id = $1 AND customer_id = $2', [tagId, a.societyId]);
  return rows.length ? { a, tagId } : { error: 'Not found', status: 404 };
}

// PATCH { name?, color?, sortOrder? } — Society Admins.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const r = await managed(req, params);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const b = await req.json().catch(() => ({}));
  const sets: string[] = []; const vals: unknown[] = [];
  const set = (c: string, v: unknown) => { vals.push(v); sets.push(`${c} = $${vals.length}`); };
  if (b.name !== undefined) {
    const name = readName(b.name, 40);
    if (!name) return NextResponse.json({ error: 'Give the tag a name' }, { status: 400 });
    const others = (await eventTags(r.a.societyId)).filter(t => t.id !== r.tagId);
    if (others.some(t => t.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'There’s already a tag with that name' }, { status: 400 });
    set('name', await sealText(r.a.societyId, name));
  }
  if (b.color !== undefined) set('color', readColor(b.color, '#3b82f6'));
  if (Number.isInteger(b.sortOrder)) set('sort_order', b.sortOrder);
  if (sets.length) { vals.push(r.tagId); await pool.query(`UPDATE society_event_tags SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals); }
  return NextResponse.json({ ok: true });
}

// DELETE — Society Admins. The last tag stays. Events left with no tag get the first remaining one.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const r = await managed(req, params);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: rest } = await client.query(
      'SELECT id FROM society_event_tags WHERE customer_id = $1 AND id <> $2 ORDER BY sort_order, created_at', [r.a.societyId, r.tagId]);
    if (!rest.length) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Keep at least one event tag' }, { status: 400 }); }
    await client.query(
      `INSERT INTO society_event_tag_links (event_id, tag_id)
       SELECT l.event_id, $2 FROM society_event_tag_links l
       WHERE l.tag_id = $1 AND NOT EXISTS (SELECT 1 FROM society_event_tag_links o WHERE o.event_id = l.event_id AND o.tag_id <> $1)
       ON CONFLICT DO NOTHING`, [r.tagId, rest[0].id]);
    await client.query('DELETE FROM society_event_tags WHERE id = $1', [r.tagId]);
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
