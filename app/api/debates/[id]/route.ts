import { NextRequest, NextResponse } from 'next/server';
import { screenImageUpload } from '@/lib/imageScan';
import { writeFile, mkdir } from 'fs/promises';
import path from 'path';
import pool from '@/lib/db';
import { getSession } from '@/lib/auth';
import { isSocietyModerator } from '@/lib/roles';
import { openDeep } from '@/lib/societyCrypto';
import { debateE2E, sealDebate } from '@/lib/debateCrypto';
import { lockSafe } from '@/lib/lockSafe';
import { SUBJECT_KEYS } from '@/components/chamber/constants';
import { readTopics } from '@/lib/societyTopics';


const VALID_SUBJECTS = new Set(SUBJECT_KEYS);

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png':  'png',
  'image/webp': 'webp',
};

type Params = { params: Promise<{ id: string }> };

async function getDebate(id: string) {
  const { rows } = await pool.query(
    `SELECT s.id, s.stat_title, s.stat_description, s.subject_area, s.topics,
            s.customer_id, s.debate_visibility, s.image_path, s.created_at, s.created_by,
            u.user_handle AS creator_handle,
            COUNT(c.id)::int AS child_count
     FROM   statements s
     LEFT   JOIN users u ON u.id = s.created_by
     LEFT   JOIN statements c ON c.resolution_id = s.id
     WHERE  s.id = $1 AND s.stat_type = 'resolution'
     GROUP  BY s.id, u.user_handle`,
    [id]
  );
  return rows[0] ? openDeep(rows[0]) : null;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const { id } = await params;
  const debate = await getDebate(id);
  if (!debate || !await isSocietyModerator(session, debate.customer_id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  // Sealed debates: the browser opens and seals the text with the Society's debate keys
  const e2e = await debateE2E(id);
  return NextResponse.json({ ...debate, sealed: e2e ? { id: e2e.id, epoch: e2e.epoch } : null });
}

async function handlePATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const { id } = await params;
  const debate = await getDebate(id);
  if (!debate) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!await isSocietyModerator(session, debate.customer_id)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const contentType = req.headers.get('content-type') ?? '';

  // Multipart: image replacement only
  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData();
    const file = formData.get('image') as File | null;
    if (!file) return NextResponse.json({ error: 'No image provided' }, { status: 400 });

    const ext = ALLOWED_IMAGE_TYPES[file.type];
    if (!ext) return NextResponse.json({ error: 'JPEG, PNG or WebP only' }, { status: 400 });
    if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'Max 5 MB' }, { status: 400 });

    const bytes = Buffer.from(await file.arrayBuffer());
    const screen = await screenImageUpload({ bytes, mime: file.type, fileName: file.name, userId: session.sub,
      societyId: (debate.customer_id as number | null) ?? null, where: 'debate image' });
    if (!screen.ok) return NextResponse.json({ error: screen.error }, { status: 422 });
    const filename   = `${id}.${ext}`;
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads', 'debates');
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, filename), bytes);

    const imagePath = `/uploads/debates/${filename}`;
    await pool.query('UPDATE statements SET image_path = $1 WHERE id = $2', [imagePath, id]);
    return NextResponse.json({ imagePath });
  }

  // JSON: update fields
  const body = await req.json();
  const { title, description, subjectArea, removeImage } = body;
  const topics = body.topics === undefined ? null : readTopics(body.topics) ?? [];
  if (topics && !topics.length) return NextResponse.json({ error: 'Choose at least one topic' }, { status: 400 });

  if (title !== undefined) {
    if (!title.trim()) return NextResponse.json({ error: 'Title cannot be empty' }, { status: 400 });
    if (title.trim().length > 500 && !title.startsWith('sn1:')) return NextResponse.json({ error: 'Title too long' }, { status: 400 });
  }
  if (subjectArea !== undefined && !VALID_SUBJECTS.has(subjectArea)) {
    return NextResponse.json({ error: 'Invalid subject area' }, { status: 400 });
  }

  await pool.query(
    `UPDATE statements
     SET stat_title       = COALESCE($1, stat_title),
         stat_description = CASE WHEN $2::boolean THEN $3 ELSE COALESCE($4, stat_description) END,
         subject_area     = COALESCE($5, subject_area),
         image_path       = CASE WHEN $6::boolean THEN NULL ELSE image_path END,
         topics           = COALESCE($8::text[], topics)
     WHERE id = $7`,
    [
      await sealDebate(id, title?.trim() ?? null),
      description !== undefined,
      await sealDebate(id, description?.trim() || null),
      await sealDebate(id, description?.trim() ?? null),
      topics ? null : subjectArea ?? null,
      removeImage === true,
      id,
      topics,
    ]
  );

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const { id } = await params;
  const debate = await getDebate(id);
  if (!debate) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!await isSocietyModerator(session, debate.customer_id)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (debate.child_count > 0) {
    return NextResponse.json(
      { error: `Cannot delete: this resolution has ${debate.child_count} statement${debate.child_count > 1 ? 's' : ''} attached to it.` },
      { status: 409 }
    );
  }

  await pool.query('DELETE FROM statements WHERE id = $1', [id]);
  return NextResponse.json({ ok: true });
}

export const PATCH = lockSafe(handlePATCH);
