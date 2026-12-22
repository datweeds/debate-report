// Linked Societies. A Society invites other Societies to receive what it pushes; each one's
// admins accept once (the "handshake"), after which the sender's admins push events, folders
// and documents to it with no further approval. Links are one way: from sends, to receives.
// A Society may send to many and receive from many. Invitations not answered in
// LAPSE_DAYS lapse, and the sender's admins are told.
// A pushed item is a reference to the original, never a copy: the receiving Society's members
// see it read-only and always current, until it's unshared, deleted, sealed or the link ends.
// A pushed folder covers everything inside it, now and later. Sealed (end-to-end encrypted)
// calendars, folders and documents can't be pushed: only the owning Society's members can open them.

import pool from './db';
import { openRows } from './societyCrypto';
import { folderTree, sealRoots } from './sealed/folders';
import { sealedSection } from './sealed/server';
import { pushToUsers } from './push';
import { sendMemberNotice, PRODUCT_URL } from './postmark';
import { resolveSocietyId } from './societyRef';

export const LAPSE_DAYS = 5;
const UUID = /^[0-9a-f-]{36}$/i;

export type ShareKind = 'event' | 'folder' | 'document';
type Out = { id: string; toId: number; name: string };

/** The Societies this one sends to (accepted links). */
export async function linksOut(sid: number): Promise<Out[]> {
  const { rows } = await pool.query(
    `SELECT l.id, c.id AS to_id, c.name FROM society_links l JOIN customers c ON c.id = l.to_id
     WHERE l.from_id = $1 AND l.status = 'active' ORDER BY c.name`, [sid]);
  return rows.map(r => ({ id: r.id, toId: r.to_id, name: r.name }));
}

const lapsesAt = (created: string | Date) => new Date(new Date(created).getTime() + LAPSE_DAYS * 86400000).toISOString();

/** Everything the Society Admin page shows: who this Society sends to (and how each invitation stands), and who sends to it. */
export async function linkState(sid: number) {
  const { rows: out } = await pool.query(
    `SELECT l.id, l.status, l.created_at, COALESCE(l.ended_at, l.decided_at) AS at, c.name,
            (SELECT count(*)::int FROM society_link_shares s WHERE s.link_id = l.id) AS shared
     FROM society_links l JOIN customers c ON c.id = l.to_id
     WHERE l.from_id = $1 AND (l.status IN ('pending', 'active')
       OR (l.status IN ('rejected', 'lapsed', 'ended') AND COALESCE(l.ended_at, l.decided_at) > NOW() - interval '30 days'))
     ORDER BY CASE l.status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, c.name`, [sid]);
  // A Society asked again after a decline shows once: its latest invitation
  const seen = new Set<string>();
  const sending = out.filter(r => (seen.has(r.name) ? false : (seen.add(r.name), true))).map(r => ({
    id: r.id as string, name: r.name as string, status: r.status as string, askedAt: r.created_at, at: r.at,
    lapsesAt: r.status === 'pending' ? lapsesAt(r.created_at) : null, shared: r.shared as number,
  }));
  const { rows: inc } = await pool.query(
    `SELECT l.id, l.status, l.created_at, l.decided_at, c.name,
            (SELECT count(*)::int FROM society_link_shares s WHERE s.link_id = l.id) AS shared
     FROM society_links l JOIN customers c ON c.id = l.from_id
     WHERE l.to_id = $1 AND l.status IN ('pending', 'active') ORDER BY l.status DESC, c.name`, [sid]);
  const receiving = inc.map(r => ({
    id: r.id as string, name: r.name as string, status: r.status as string, askedAt: r.created_at, at: r.decided_at,
    lapsesAt: r.status === 'pending' ? lapsesAt(r.created_at) : null, shared: r.shared as number,
  }));
  return { sending, receiving };
}

// ── Telling Society Admins ───────────────────────────────────────────────────

async function admins(sid: number): Promise<string[]> {
  const { rows } = await pool.query(`SELECT user_id::text AS id FROM customer_roles WHERE tenant_id = $1 AND role = 'customer_admin'`, [sid]);
  return rows.map(r => r.id);
}

async function tellAdmins(sid: number, title: string, line: string, extra: string[] = []) {
  const ids = [...new Set([...(await admins(sid)), ...extra])];
  if (!ids.length) return;
  const url = `/dashboard/societies?society=${sid}`;
  await pushToUsers(ids, { title, body: line, url, tag: `${sid}:link` }, { kind: 'inbox', societyId: sid }).catch(() => {});
  const { rows } = await pool.query(
    `SELECT email FROM users WHERE id::text = ANY($1::text[]) AND email IS NOT NULL AND email_verified_at IS NOT NULL`, [ids]);
  for (const u of rows) await sendMemberNotice({ to: u.email, subject: title, text: `${line}\n\nSociety Admin: ${PRODUCT_URL}${url}` });
}
const tell = (...a: Parameters<typeof tellAdmins>) => void tellAdmins(...a).catch(err => console.error('[links] tell', err));

const nameOf = async (sid: number) => ((await pool.query('SELECT name FROM customers WHERE id = $1', [sid])).rows[0]?.name as string) ?? 'a Society';

// ── The handshake ────────────────────────────────────────────────────────────

/** The Society an admin typed: its web address (new.vote/society/…), its short name, or its number. */
async function readTarget(raw: unknown): Promise<number | null> {
  if (typeof raw !== 'string') return null;
  let v = raw.trim().slice(0, 300);
  const m = v.match(/\/society\/([^/?#\s]+)/i);
  if (m) v = m[1];
  v = v.replace(/^@/, '').replace(/\/+$/, '');
  if (!v || !/^[a-z0-9-]+$/i.test(v)) return null;
  return resolveSocietyId(v);
}

/**
 * For the invite box: Societies this admin owns, helps run or belongs to, whose names match
 * what they've typed. Not this Society, and not ones it already sends to or has invited.
 */
export async function suggestSocieties(sid: number, userId: string, q: string) {
  const words = q.trim().toLowerCase().slice(0, 60).replace(/[%_\\]/g, '');
  if (!words) return [];
  const { rows } = await pool.query(
    `SELECT c.id, c.name, c.subdomain FROM customers c
     WHERE c.id <> $1 AND COALESCE(c.status, 'active') = 'active' AND c.purge_after IS NULL
       AND (c.owner_id::text = $2
         OR EXISTS (SELECT 1 FROM customer_members m WHERE m.customer_id = c.id AND m.user_id::text = $2)
         OR EXISTS (SELECT 1 FROM customer_roles r WHERE r.tenant_id = c.id AND r.user_id::text = $2))
       AND NOT EXISTS (SELECT 1 FROM society_links l WHERE l.from_id = $1 AND l.to_id = c.id AND l.status IN ('pending', 'active'))
       AND (lower(c.name) LIKE '%' || $3 || '%' OR lower(c.subdomain) LIKE '%' || $3 || '%')
     ORDER BY lower(c.name) LIKE $3 || '%' DESC, c.name LIMIT 8`,
    [sid, userId, words]);
  return rows.map(r => ({ id: r.id as number, name: r.name as string, slug: r.subdomain as string | null }));
}

/** Invite another Society to receive what this one pushes. */
export async function requestLink(sid: number, userId: string, raw: unknown): Promise<{ ok: true; otherName: string } | { error: string }> {
  const target = await readTarget(raw);
  if (target == null) return { error: 'No Society found at that address. Paste its web address, for example new.vote/society/its-name.' };
  if (target === sid) return { error: 'That’s this Society.' };
  const { rows: [t] } = await pool.query(
    `SELECT id, name FROM customers WHERE id = $1 AND COALESCE(status, 'active') = 'active' AND purge_after IS NULL`, [target]);
  if (!t) return { error: 'That Society isn’t open, so it can’t be linked.' };
  const { rows: [busy] } = await pool.query(
    `SELECT status FROM society_links WHERE from_id = $1 AND to_id = $2 AND status IN ('pending', 'active')`, [sid, target]);
  if (busy) return { error: busy.status === 'active' ? `This Society already sends to ${t.name}.` : `${t.name} already has an invitation waiting.` };
  try {
    await pool.query('INSERT INTO society_links (from_id, to_id, requested_by) VALUES ($1, $2, $3)', [sid, target, userId]);
  } catch (err) {
    if ((err as { code?: string }).code === '23505') return { error: `${t.name} already has an invitation waiting.` };
    throw err;
  }
  const me = await nameOf(sid);
  tell(target, `${me} would like to share with ${t.name}`,
    `The Society Admins of ${me} invite ${t.name} to receive events and documents they choose to share. Shared items stay ${me}’s: your members can read them, and they keep up to date. Accept or decline in Society Admin within ${LAPSE_DAYS} days.`);
  return { ok: true, otherName: t.name };
}

/** The invited Society's admins accept or decline. */
export async function decideLink(sid: number, userId: string, linkId: unknown, accept: boolean): Promise<{ ok: true } | { error: string }> {
  if (typeof linkId !== 'string' || !UUID.test(linkId)) return { error: 'Bad request' };
  const { rows: [l] } = await pool.query(
    `UPDATE society_links SET status = $4, decided_by = $3, decided_at = NOW()
     WHERE id = $2 AND to_id = $1 AND status = 'pending' RETURNING from_id, requested_by`, [sid, linkId, userId, accept ? 'active' : 'rejected']);
  if (!l) return { error: 'That invitation isn’t waiting any more (it may have lapsed or been withdrawn).' };
  const me = await nameOf(sid), them = await nameOf(l.from_id);
  tell(l.from_id, accept ? `${me} accepted ${them}’s invitation` : `${me} declined ${them}’s invitation`,
    accept ? `${me} now receives what ${them} shares. Society Admins can push events, folders and documents to ${me}.`
      : `The Society Admins of ${me} declined to receive what ${them} shares.`, l.requested_by ? [l.requested_by] : []);
  return { ok: true };
}

/** The sender withdraws an invitation or stops sending; the receiver stops receiving. Sharing over it ends. */
export async function endLink(sid: number, linkId: unknown): Promise<{ ok: true; what: 'withdrawn' | 'ended' } | { error: string }> {
  if (typeof linkId !== 'string' || !UUID.test(linkId)) return { error: 'Bad request' };
  const { rows: [l] } = await pool.query(
    `SELECT from_id, to_id, status FROM society_links WHERE id = $1 AND (from_id = $2 OR to_id = $2) AND status IN ('pending', 'active')`, [linkId, sid]);
  if (!l) return { error: 'That link has already ended.' };
  if (l.status === 'pending') {
    if (l.from_id !== sid) return { error: 'Accept or decline the invitation instead.' };
    await pool.query(`UPDATE society_links SET status = 'cancelled', ended_at = NOW(), ended_by = $2 WHERE id = $1`, [linkId, sid]);
    return { ok: true, what: 'withdrawn' };
  }
  await pool.query(`UPDATE society_links SET status = 'ended', ended_at = NOW(), ended_by = $2 WHERE id = $1`, [linkId, sid]);
  await pool.query('DELETE FROM society_link_shares WHERE link_id = $1', [linkId]);
  const me = await nameOf(sid), other = l.from_id === sid ? l.to_id : l.from_id, them = await nameOf(other);
  tell(other, l.from_id === sid ? `${me} stopped sharing with ${them}` : `${me} stopped receiving from ${them}`,
    l.from_id === sid ? `The Society Admins of ${me} ended the link: ${them} no longer sees what ${me} shared.`
      : `The Society Admins of ${me} ended the link: ${me} no longer sees what ${them} shared with it.`);
  return { ok: true, what: 'ended' };
}

/** Hourly: invitations not answered in time lapse, and the sender's admins are told. */
export async function linkPass() {
  const { rows } = await pool.query(
    `UPDATE society_links SET status = 'lapsed', decided_at = NOW()
     WHERE status = 'pending' AND created_at < NOW() - make_interval(days => $1)
     RETURNING from_id, to_id, requested_by`, [LAPSE_DAYS]);
  for (const l of rows) {
    const me = await nameOf(l.from_id), them = await nameOf(l.to_id);
    await tellAdmins(l.from_id, `${them} didn’t answer ${me}’s invitation`,
      `${them}’s Society Admins didn’t answer ${me}’s invitation to receive shared items within ${LAPSE_DAYS} days, so it has lapsed and nothing is shared with them. You can invite them again in Society Admin.`,
      l.requested_by ? [l.requested_by] : []).catch(err => console.error('[links] lapse', err));
  }
}

// ── Pushing (the sending Society) ────────────────────────────────────────────

type Flags = {
  links: Out[];
  direct: Map<string, Set<string>>;    // item id → the links it's pushed over on its own
  covered: Map<string, Set<string>>;   // folder id → the links a pushed folder (it, or one above it) covers it over
};

/** Which of this Society's items are pushed, and to whom. */
export async function pushedFlags(sid: number): Promise<Flags> {
  const links = await linksOut(sid);
  const flags: Flags = { links, direct: new Map(), covered: new Map() };
  if (!links.length) return flags;
  const { rows } = await pool.query(
    'SELECT link_id, kind, item_id FROM society_link_shares WHERE owner_id = $1 AND link_id = ANY($2::uuid[])', [sid, links.map(l => l.id)]);
  const add = (m: Map<string, Set<string>>, k: string, v: string) => { if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(v); };
  for (const r of rows) {
    add(flags.direct, r.item_id, r.link_id);
    if (r.kind === 'folder') for (const id of await folderTree(sid, r.item_id)) add(flags.covered, id, r.link_id);
  }
  return flags;
}

/** For a list: how an item is pushed. 'direct' (itself, to someone), 'folder' (only inside a pushed folder) or null. */
export function flagOf(f: Flags, kind: ShareKind, id: string, folderId?: string | null): 'direct' | 'folder' | null {
  if (!f.links.length) return null;
  if (f.direct.has(id)) return 'direct';
  if (kind === 'folder') return f.covered.has(id) ? 'folder' : null;
  if (kind === 'document') return folderId && f.covered.has(folderId) ? 'folder' : null;
  return null;
}

/** What can be pushed: problems that rule it out, and what it holds. */
async function checkItem(sid: number, kind: ShareKind, id: string) {
  const roots = await sealRoots(sid);
  if (kind === 'event') {
    const { rows: [e] } = await pool.query('SELECT title FROM society_events WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [id, sid]);
    if (!e) return { error: 'Event not found' };
    if (await sealedSection(sid, 'calendar')) return { error: 'This calendar is sealed (end-to-end encrypted), so its events can’t be pushed.' };
    return { folders: 0, documents: 0, parent: null as string | null, tree: [] as string[] };
  }
  if (kind === 'folder') {
    const { rows: [f] } = await pool.query('SELECT parent_id FROM document_folders WHERE id = $1 AND customer_id = $2', [id, sid]);
    if (!f) return { error: 'Folder not found' };
    if (roots.get(id)) return { error: 'Sealed folders can’t be pushed.' };
    const tree = (await folderTree(sid, id)).filter(x => !roots.get(x));
    const { rows: [n] } = await pool.query(
      `SELECT count(*)::int AS n FROM documents WHERE customer_id = $1 AND folder_id = ANY($2::uuid[]) AND deleted_at IS NULL AND protection IS DISTINCT FROM 'sealed'`,
      [sid, tree]);
    return { folders: tree.length, documents: n.n as number, parent: f.parent_id as string | null, tree };
  }
  const { rows: [d] } = await pool.query('SELECT folder_id, protection FROM documents WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL', [id, sid]);
  if (!d) return { error: 'Document not found' };
  if (d.protection === 'sealed' || (d.folder_id && roots.get(d.folder_id))) return { error: 'Sealed documents can’t be pushed.' };
  return { folders: 0, documents: 1, parent: d.folder_id as string | null, tree: [] as string[] };
}

const readKind = (k: unknown): ShareKind | null => (k === 'event' || k === 'folder' || k === 'document' ? k : null);

/** For the push pop-up: each Society this one sends to, and whether the item already goes there. */
export async function pushTargets(sid: number, rawKind: unknown, id: unknown) {
  const kind = readKind(rawKind);
  if (!kind || typeof id !== 'string' || !UUID.test(id)) return { error: 'Bad request', status: 400 };
  const item = await checkItem(sid, kind, id);
  if ('error' in item) return { error: item.error, status: 409 };
  const f = await pushedFlags(sid);
  const inherited = kind === 'folder' ? (item.parent ? f.covered.get(item.parent) : undefined) : kind === 'document' && item.parent ? f.covered.get(item.parent) : undefined;
  return {
    folders: item.folders, documents: item.documents,
    targets: f.links.map(l => ({
      linkId: l.id, name: l.name,
      state: f.direct.get(id)?.has(l.id) ? 'pushed' : inherited?.has(l.id) ? 'folder' : 'no',
    })),
  };
}

/**
 * Push an item to the chosen Societies and stop pushing it to the rest (of those it was pushed
 * to on its own; an item inside a pushed folder goes wherever the folder goes).
 */
export async function setPushes(sid: number, userId: string, rawKind: unknown, id: unknown, chosen: unknown) {
  const kind = readKind(rawKind);
  if (!kind || typeof id !== 'string' || !UUID.test(id) || !Array.isArray(chosen)) return { error: 'Bad request', status: 400 };
  const t = await pushTargets(sid, kind, id);
  if ('error' in t) return t;
  if (!t.targets.length) return { error: 'This Society doesn’t send to any other Society yet. A Society Admin can invite one in Society Admin.', status: 409 };
  const want = new Set(chosen.filter((c): c is string => typeof c === 'string'));
  const added: string[] = [], removed: string[] = [];
  const tree = kind === 'folder' ? (await checkItem(sid, kind, id) as { tree: string[] }).tree : [];
  for (const target of t.targets) {
    if (target.state === 'folder') continue;
    if (want.has(target.linkId) && target.state === 'no') {
      await pool.query(
        `INSERT INTO society_link_shares (link_id, owner_id, kind, item_id, shared_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [target.linkId, sid, kind, id, userId]);
      // Anything inside a folder that was pushed on its own is now covered by the folder
      if (kind === 'folder') await pool.query(
        `DELETE FROM society_link_shares WHERE link_id = $1 AND owner_id = $2 AND (
           (kind = 'folder' AND item_id = ANY($3::uuid[]) AND item_id <> $4)
           OR (kind = 'document' AND item_id IN (SELECT id FROM documents WHERE folder_id = ANY($3::uuid[]))))`,
        [target.linkId, sid, tree, id]);
      added.push(target.name);
    } else if (!want.has(target.linkId) && target.state === 'pushed') {
      await pool.query('DELETE FROM society_link_shares WHERE link_id = $1 AND owner_id = $2 AND kind = $3 AND item_id = $4', [target.linkId, sid, kind, id]);
      removed.push(target.name);
    }
  }
  return { ok: true as const, added, removed, count: kind === 'event' ? 1 : t.folders + t.documents, folders: t.folders, documents: t.documents };
}

// ── Reading what was pushed (a receiving Society) ────────────────────────────

/** Each Society sending to this one, with what it has pushed. */
async function incoming(sid: number) {
  const { rows: links } = await pool.query(
    `SELECT l.id, c.id AS owner, c.name FROM society_links l JOIN customers c ON c.id = l.from_id
     WHERE l.to_id = $1 AND l.status = 'active' ORDER BY c.name`, [sid]);
  if (!links.length) return [];
  const { rows } = await pool.query('SELECT link_id, kind, item_id FROM society_link_shares WHERE link_id = ANY($1::uuid[])', [links.map(l => l.id)]);
  return links.map(l => ({
    linkId: l.id as string, owner: l.owner as number, name: l.name as string,
    rows: rows.filter(r => r.link_id === l.id) as { kind: ShareKind; item_id: string }[],
  }));
}

/** Pushed events in a date range, read-only, each marked with the Society it comes from, with that Society's tags on them. */
export async function linkedEvents(sid: number, from: Date, to: Date) {
  const out: Record<string, unknown>[] = [];
  const tags: { id: string; name: string; color: string; from: string }[] = [];
  for (const inc of await incoming(sid)) {
    const ids = inc.rows.filter(r => r.kind === 'event').map(r => r.item_id);
    if (!ids.length || await sealedSection(inc.owner, 'calendar')) continue;
    const { rows } = await pool.query(
      `SELECT e.id, e.title, e.description, e.location, e.starts_at, e.ends_at, e.all_day, e.response_visibility, e.series_id
       FROM society_events e
       WHERE e.customer_id = $1 AND e.id = ANY($2::uuid[]) AND e.deleted_at IS NULL AND e.starts_at < $4
         AND COALESCE(e.ends_at, e.starts_at) + CASE WHEN e.all_day THEN interval '1 day' ELSE interval '0' END > $3`,
      [inc.owner, ids, from, to]);
    await openRows(inc.owner, rows, ['title', 'description', 'location']);
    const { rows: links } = await pool.query(
      `SELECT l.event_id, t.id, t.name, t.color FROM society_event_tag_links l JOIN society_event_tags t ON t.id = l.tag_id
       WHERE l.event_id = ANY($1::uuid[]) ORDER BY t.sort_order`, [rows.map(e => e.id)]);
    await openRows(inc.owner, links, ['name']);
    for (const l of links) if (!tags.some(t => t.id === l.id)) tags.push({ id: l.id, name: l.name, color: l.color, from: inc.name });
    for (const e of rows) out.push({
      ...e, created_by_handle: null, responses: null, series_rule: null, is_public: false,
      tag_ids: links.filter(l => l.event_id === e.id).map(l => l.id), from: { id: inc.owner, name: inc.name },
    });
  }
  return { events: out, tags };
}

/** One sender's pushed folders' trees (sealed parts left out) and the documents it pushed on their own. */
async function scopeOf(inc: Awaited<ReturnType<typeof incoming>>[number]) {
  const roots = await sealRoots(inc.owner);
  const top = inc.rows.filter(r => r.kind === 'folder' && !roots.get(r.item_id)).map(r => r.item_id);
  const covered = new Set<string>();
  for (const f of top) for (const id of await folderTree(inc.owner, f)) if (!roots.get(id)) covered.add(id);
  return { ...inc, top, covered, docs: inc.rows.filter(r => r.kind === 'document').map(r => r.item_id) };
}

const DOC_COLS = `d.id, d.kind, d.title, d.description, d.url, d.file_name, d.mime_type, d.size_bytes, d.created_at, d.updated_at, d.version, d.folder_id`;

async function listing(s: Awaited<ReturnType<typeof scopeOf>>, folderId: string | null) {
  const [{ rows: folders }, { rows: items }] = await Promise.all([
    pool.query(
      `SELECT f.id, f.name,
              (SELECT count(*)::int FROM documents d WHERE d.folder_id = f.id AND d.deleted_at IS NULL AND d.protection IS DISTINCT FROM 'sealed')
            + (SELECT count(*)::int FROM document_folders c WHERE c.parent_id = f.id AND c.protection IS DISTINCT FROM 'sealed') AS item_count
       FROM document_folders f WHERE f.customer_id = $1 AND ${folderId ? 'f.parent_id = $2' : 'f.id = ANY($2::uuid[])'}`,
      [s.owner, folderId ?? s.top]),
    pool.query(
      `SELECT ${DOC_COLS} FROM documents d WHERE d.customer_id = $1 AND d.deleted_at IS NULL AND d.protection IS DISTINCT FROM 'sealed'
         AND ${folderId ? 'd.folder_id = $2' : 'd.id = ANY($2::uuid[])'} ORDER BY d.created_at DESC`,
      [s.owner, folderId ?? s.docs]),
  ]);
  const shown = folders.filter(f => s.covered.has(f.id));
  await Promise.all([openRows(s.owner, shown, ['name']), openRows(s.owner, items, ['title', 'description', 'url', 'file_name'])]);
  shown.sort((x, y) => String(x.name).localeCompare(String(y.name)));
  const tags = await docTagsOf(s.owner, items.map(i => i.id));
  for (const i of items) i.tags = tags.get(i.id) ?? [];
  return { folders: shown, items };
}

type DocTagChip = { id: string; name: string; color: string };

/** The sending Society's tags on its documents, by document. */
async function docTagsOf(owner: number, docIds: string[]): Promise<Map<string, DocTagChip[]>> {
  const out = new Map<string, DocTagChip[]>();
  if (!docIds.length) return out;
  const { rows } = await pool.query(
    `SELECT l.document_id, t.id, t.name, t.color FROM document_tag_links l JOIN society_doc_tags t ON t.id = l.tag_id
     WHERE l.document_id = ANY($1::uuid[]) AND t.customer_id = $2 ORDER BY t.sort_order, t.created_at`, [docIds, owner]);
  await openRows(owner, rows, ['name']);
  for (const r of rows) out.set(r.document_id, [...(out.get(r.document_id) ?? []), { id: r.id, name: r.name, color: r.color }]);
  return out;
}

/** Every document one sender has pushed: on its own, or anywhere inside a pushed folder. */
async function scopeDocs(s: Awaited<ReturnType<typeof scopeOf>>) {
  const { rows } = await pool.query(
    `SELECT ${DOC_COLS} FROM documents d WHERE d.customer_id = $1 AND d.deleted_at IS NULL AND d.protection IS DISTINCT FROM 'sealed'
       AND (d.id = ANY($2::uuid[]) OR d.folder_id = ANY($3::uuid[])) ORDER BY d.created_at DESC`,
    [s.owner, s.docs, [...s.covered]]);
  return rows;
}

/** The tags on documents pushed to this Society (each sender's own), for its tag filter. */
export async function linkedDocTags(sid: number) {
  const out: (DocTagChip & { from: string })[] = [];
  for (const inc of await incoming(sid)) {
    if (!inc.rows.some(r => r.kind !== 'event')) continue;
    const s = await scopeOf(inc);
    const tags = await docTagsOf(s.owner, (await scopeDocs(s)).map(d => d.id));
    for (const list of tags.values()) for (const t of list) if (!out.some(x => x.id === t.id)) out.push({ ...t, from: s.name });
  }
  return out;
}

/**
 * Find in what was pushed: documents with all the words (title, description, file name, link)
 * and every tag named (tags match by name, so a tag here finds the sender's tag of the same name).
 */
export async function linkedFind(sid: number, q: string, tagNames: string[]) {
  const words = q.trim().toLowerCase().slice(0, 100).split(/\s+/).filter(Boolean);
  const want = tagNames.map(n => n.trim().toLowerCase()).filter(Boolean).slice(0, 20);
  const found: Record<string, unknown>[] = [];
  for (const inc of await incoming(sid)) {
    if (!inc.rows.some(r => r.kind !== 'event')) continue;
    const s = await scopeOf(inc);
    const docs = await scopeDocs(s);
    if (!docs.length) continue;
    await openRows(s.owner, docs, ['title', 'description', 'url', 'file_name']);
    const tags = await docTagsOf(s.owner, docs.map(d => d.id));
    const { rows: folders } = await pool.query('SELECT id, parent_id, name FROM document_folders WHERE id = ANY($1::uuid[])', [[...s.covered]]);
    await openRows(s.owner, folders, ['name']);
    const byId = new Map(folders.map(f => [f.id as string, f]));
    // Where it is, from the pushed folder down
    const pathOf = (fid: string | null) => {
      const names: string[] = [];
      for (let f = fid ? byId.get(fid) : undefined, n = 0; f && n < 50; n++) {
        names.unshift(String(f.name));
        if (s.top.includes(f.id)) break;
        f = f.parent_id ? byId.get(f.parent_id) : undefined;
      }
      return names.join(' / ');
    };
    for (const d of docs) {
      const t = tags.get(d.id) ?? [];
      const text = [d.title, d.description, d.file_name, d.url].filter(Boolean).join(' ').toLowerCase();
      if (!words.every(w => text.includes(w))) continue;
      if (!want.every(n => t.some(x => x.name.trim().toLowerCase() === n))) continue;
      found.push({ ...d, tags: t, from: { id: s.owner, name: s.name }, folder_path: s.docs.includes(d.id) ? '' : pathOf(d.folder_id) });
    }
  }
  return { items: found.slice(0, 300), total: found.length };
}

/**
 * What linked Societies have pushed: with no folder, each sender's pushed folders and documents;
 * with a folder (and the Society it belongs to), that folder's contents and the way back up.
 */
export async function linkedListing(sid: number, owner: number | null, folderId: string | null) {
  const all = await incoming(sid);
  if (!folderId) {
    const senders = [];
    for (const inc of all) {
      if (!inc.rows.some(r => r.kind !== 'event')) continue;
      const s = await scopeOf(inc);
      const l = await listing(s, null);
      if (l.folders.length || l.items.length) senders.push({ from: { id: s.owner, name: s.name }, ...l });
    }
    return { senders };
  }
  const inc = all.find(i => i.owner === owner);
  if (!inc) return { missing: true as const };
  const s = await scopeOf(inc);
  if (!s.covered.has(folderId)) return { missing: true as const };
  const { rows } = await pool.query(
    `WITH RECURSIVE up AS (
       SELECT id, parent_id, name, 0 AS depth FROM document_folders WHERE id = $1 AND customer_id = $2
       UNION ALL SELECT f.id, f.parent_id, f.name, up.depth + 1 FROM document_folders f JOIN up ON f.id = up.parent_id)
     SELECT id, name FROM up ORDER BY depth DESC`, [folderId, s.owner]);
  const path = rows.slice(Math.max(0, rows.findIndex(r => s.top.includes(r.id))));
  await openRows(s.owner, path, ['name']);
  return { from: { id: s.owner, name: s.name }, folderId, path, ...await listing(s, folderId) };
}

/** One pushed document (on its own, or inside a pushed folder), with the Society that owns it. */
export async function linkedDocument(sid: number, docId: string) {
  if (!UUID.test(docId)) return null;
  const { rows: [d] } = await pool.query(
    `SELECT ${DOC_COLS}, d.customer_id, d.stored_name, d.body FROM documents d
     WHERE d.id = $1 AND d.deleted_at IS NULL AND d.protection IS DISTINCT FROM 'sealed'`, [docId]);
  if (!d) return null;
  const inc = (await incoming(sid)).find(i => i.owner === d.customer_id);
  if (!inc) return null;
  const s = await scopeOf(inc);
  if (!(s.docs.includes(d.id) || (d.folder_id && s.covered.has(d.folder_id)))) return null;
  return { owner: s.owner, ownerName: s.name, doc: d };
}
