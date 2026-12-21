import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { sealText } from '@/lib/societyCrypto';
import { lockSafe } from '@/lib/lockSafe';
import { readColor, readName, UUID_RE } from '@/lib/tasks';
import { guard } from '@/lib/library/http';
import { libraryTags } from '@/lib/library/server';

type Params = { params: Promise<{ id: string; tagId: string }> };

async function mine(sid: number, tagId: string) {
  if (!UUID_RE.test(tagId)) return false;
  const { rows } = await pool.query('SELECT 1 FROM library_tags WHERE id = $1 AND customer_id = $2', [tagId, sid]);
  return rows.length > 0;
}

// PATCH { name?, color?, sortOrder? } — librarians.
async function handlePATCH(req: NextRequest, { params }: Params) {
  const { id, tagId } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  const sid = g.a.societyId;
  if (!(await mine(sid, tagId))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const sets: string[] = []; const vals: unknown[] = [];
  const set = (c: string, v: unknown) => { vals.push(v); sets.push(`${c} = $${vals.length}`); };
  if (b.name !== undefined) {
    const name = readName(b.name, 40);
    if (!name) return NextResponse.json({ error: 'Give the tag a name' }, { status: 400 });
    if ((await libraryTags(sid)).some(t => t.id !== tagId && t.name.toLowerCase() === name.toLowerCase())) return NextResponse.json({ error: 'There’s already a tag with that name' }, { status: 400 });
    set('name', await sealText(sid, name));
  }
  if (b.color !== undefined) set('color', readColor(b.color, '#3b82f6'));
  if (Number.isInteger(b.sortOrder)) set('sort_order', b.sortOrder);
  if (sets.length) { vals.push(tagId); await pool.query(`UPDATE library_tags SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals); }
  return NextResponse.json({ ok: true });
}

// DELETE — librarians. The tag comes off every book that has it.
async function handleDELETE(req: NextRequest, { params }: Params) {
  const { id, tagId } = await params;
  const g = await guard(req, id, 'librarian');
  if ('res' in g) return g.res;
  if (!(await mine(g.a.societyId, tagId))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await pool.query('DELETE FROM library_tags WHERE id = $1', [tagId]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
export const DELETE = lockSafe(handleDELETE);
