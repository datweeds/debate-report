// Document check-out / check-in and the archive of earlier versions. Server-only.
//
// One member at a time checks a file or note out; checking a new version in moves
// the copy it replaces into document_versions (with who made it and when it was
// archived). Any archived version can be viewed, downloaded or restored; restoring
// archives the current copy first, so nothing is ever lost by it.
// Sealed (end-to-end encrypted) folders don't keep versions: see migration 120.

import path from 'path';
import crypto from 'crypto';
import { copyFile, mkdir } from 'fs/promises';
import type { PoolClient } from 'pg';
import pool from './db';
import { removeFile, storedPath } from './documents';
import { sealRootOf } from './sealed/folders';

export type VersionedDoc = {
  id: string; customer_id: number; kind: string; folder_id: string | null; protection: string;
  title: string | null; file_name: string | null; stored_name: string | null; mime_type: string | null;
  size_bytes: number | null; body: string | null; version: number; version_note: string | null;
  uploaded_by: string | null; updated_by: string | null; created_at: string; updated_at: string | null;
  checked_out_by: string | null; checked_out_at: string | null;
};

const COLS = `id, customer_id, kind, folder_id, protection, title, file_name, stored_name, mime_type, size_bytes, body,
  version, version_note, uploaded_by, updated_by, created_at, updated_at, checked_out_by, checked_out_at`;

/** The document, locked for this transaction, if it is in this Society and not deleted. */
export async function lockDoc(client: PoolClient, societyId: number, docId: string): Promise<VersionedDoc | null> {
  const { rows: [d] } = await client.query(
    `SELECT ${COLS} FROM documents WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL FOR UPDATE`, [docId, societyId]);
  return d ?? null;
}

/** Why this document can't be checked out or versioned, or null if it can. */
export async function notVersionable(societyId: number, d: Pick<VersionedDoc, 'kind' | 'protection' | 'folder_id'>): Promise<string | null> {
  if (d.kind !== 'file' && d.kind !== 'note') return 'Only files and notes can be checked out';
  if (d.protection === 'sealed' || await sealRootOf(societyId, d.folder_id)) return 'Documents in sealed folders can’t be checked out or keep older versions yet';
  return null;
}

/** Move the current copy into the archive. Files keep their file on disk: the caller gives the document a new one. */
export async function archiveCurrent(client: PoolClient, d: VersionedDoc, byUser: string) {
  await client.query(
    `INSERT INTO document_versions (document_id, customer_id, version, kind, title, file_name, stored_name, mime_type, size_bytes, body, note, created_by, created_at, archived_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
    [d.id, d.customer_id, d.version, d.kind, d.title, d.file_name, d.stored_name, d.mime_type, d.size_bytes, d.body, d.version_note,
     d.updated_by ?? d.uploaded_by, d.updated_at ?? d.created_at, byUser]);
}

/** A fresh copy of a stored file (same Society, so the same key): each version owns its own file. */
export async function copyStored(societyId: number, storedName: string): Promise<string> {
  const fresh = `${crypto.randomUUID()}${path.extname(storedName)}`;
  await mkdir(path.dirname(storedPath(societyId, fresh)), { recursive: true });
  await copyFile(storedPath(societyId, storedName), storedPath(societyId, fresh));
  return fresh;
}

/** Remove every archived version of a document, files included (deleted, sealed, or moved to another Society). */
export async function removeVersions(societyId: number, docId: string, client: PoolClient | typeof pool = pool) {
  const { rows } = await client.query(
    'DELETE FROM document_versions WHERE document_id = $1 AND customer_id = $2 RETURNING stored_name', [docId, societyId]);
  for (const r of rows) await removeFile(societyId, r.stored_name);
  return rows.length;
}

/** "Budget.xlsx" archived 13 Dec 2026 14:05 → "Budget 2026-12-13 1405.xlsx" (UK time). */
export function archivedName(name: string, archivedAt: Date | string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(archivedAt)).map(p => [p.type, p.value]));
  const stamp = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}${parts.minute}`;
  const ext = path.extname(name);
  return ext && ext.length <= 12 ? `${name.slice(0, -ext.length)} ${stamp}${ext}` : `${name} ${stamp}`;
}

export const UUID = /^[0-9a-f-]{36}$/i;

/** Run fn in a transaction. */
export async function inTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
