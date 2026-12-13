// Document check-out / check-in and versions, against the running app (localhost:3004).
// Creates its own VERIFY-* Society and users, and removes them (and their files) at the end.
//
//   cd ~/debate-report && node scripts/doc-versions.mjs

import fs from 'fs';
import path from 'path';
import pg from 'pg';
import { SignJWT } from 'jose';

const env = ['.env.local', '.env.production.local', '.env'].filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
const get = k => [...env.matchAll(new RegExp('^' + k + '=["\']?([^"\'\\n]+)', 'mg'))].map(m => m[1]).at(-1);
const pool = new pg.Pool({ connectionString: get('DATABASE_URL') });
const B = process.env.BASE_URL ?? 'http://localhost:3004';
const STORE = get('DOCUMENTS_DIR') || path.join(process.cwd(), 'storage', 'documents');
const U = {};
let failures = 0;
const ok = (label, cond, detail = '') => { if (!cond) failures++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail !== '' ? `  (${detail})` : ''}`); };

async function user(n, tier = 'debater') {
  const { rows: [u] } = await pool.query(
    `INSERT INTO users (user_handle, user_tier, user_plan, access_code, is_sys_admin) VALUES ($1, $2, 'free', 'x-' || $1, false) RETURNING id`,
    [`VERIFY-${n}-TEST`, tier]);
  U[n] = { id: u.id, tok: await new SignJWT({ sub: u.id, handle: `VERIFY-${n}-TEST`, isSysAdmin: false, isScotparlMod: false, tier, plan: 'free', customerAdminTenants: [], topicOwnerTenants: [] })
    .setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(new TextEncoder().encode(get('JWT_SECRET'))) };
}
const cookie = who => (who ? { Cookie: 'dr_session=' + U[who].tok } : {});
const call = async (who, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json', ...cookie(who) }, body: body && JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch { /* not JSON */ } return [r.status, j];
};
const form = async (who, p, fields) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const r = await fetch(B + p, { method: 'POST', headers: cookie(who), body: fd });
  let j = null; try { j = await r.json(); } catch { /* not JSON */ } return [r.status, j];
};
const text = async (who, p) => { const r = await fetch(B + p, { headers: cookie(who) }); return [r.status, await r.text(), r.headers.get('content-disposition') ?? '']; };
const txt = (name, s) => new File([s], name, { type: 'text/plain' });
const filesOnDisk = soc => (fs.existsSync(path.join(STORE, String(soc))) ? fs.readdirSync(path.join(STORE, String(soc))).length : 0);

let soc;
try {
  for (const n of ['chair', 'ann', 'bob']) await user(n, n === 'chair' ? 'moderator' : 'debater');
  soc = (await pool.query(`INSERT INTO customers (name, subdomain, status, visibility) VALUES ('VERIFY Docs Soc', 'verify-docs-soc', 'active', 'apply') RETURNING id`)).rows[0].id;
  await pool.query(`INSERT INTO customer_roles (tenant_id, user_id, role) VALUES ($1, $2, 'customer_admin')`, [soc, U.chair.id]);
  for (const n of ['ann', 'bob']) await pool.query('INSERT INTO customer_members (customer_id, user_id) VALUES ($1, $2)', [soc, U[n].id]);
  const D = `/api/societies/${soc}/documents`;

  // ── A file: check out, check in, archive
  let [s, j] = await form('ann', D, { file: txt('Budget.txt', 'version one'), title: 'Budget' });
  const doc = j?.id, F = `${D}/${doc}`;
  ok('Ann uploads a file', s === 201 && !!doc, s);
  [s, j] = await call('ann', 'POST', `${F}/checkout`);
  ok('Ann checks it out', s === 200, j?.error);
  [s, j] = await call('bob', 'POST', `${F}/checkout`);
  ok('Bob can’t check it out while Ann has it', s === 409 && /VERIFY-ann-TEST/.test(j?.error ?? ''), j?.error);
  [s, j] = await form('bob', `${F}/checkin`, { file: txt('Budget.txt', 'bob was here') });
  ok('Bob can’t check in a version', s === 409, j?.error);
  [s, j] = await form('ann', `${F}/checkin`, { file: txt('Budget.txt', 'version two'), note: 'Added Q4' });
  ok('Ann checks in version 2', s === 200 && j?.version === 2, JSON.stringify(j));
  [s, j] = await call('bob', 'GET', D);
  const row = j?.items?.find(i => i.id === doc);
  ok('the list shows version 2, checked in by Ann, one archived', row?.version === 2 && row?.checked_in_handle === 'VERIFY-ann-TEST' && row?.version_count === 1 && !row?.checked_out_by,
    JSON.stringify({ v: row?.version, by: row?.checked_in_handle, n: row?.version_count }));
  ok('…and who updated it', row?.updated_by_handle === 'VERIFY-ann-TEST', row?.updated_by_handle);
  let [, cur] = await text('bob', `${F}/file`);
  ok('the current file is version 2', cur === 'version two', cur);
  [s, j] = await call('bob', 'GET', `${F}/versions`);
  const v1 = j?.versions?.[0];
  ok('the archive lists version 1', s === 200 && j.versions.length === 1 && v1?.version === 1, s);
  ok('its archived name has the date and time', /^Budget \d{4}-\d{2}-\d{2} \d{4}\.txt$/.test(v1?.archived_name ?? ''), v1?.archived_name);
  ok('the details show the note and status', j?.document?.version_note === 'Added Q4' && j?.document?.checked_in_by === 'VERIFY-ann-TEST', JSON.stringify(j?.document?.version_note));
  let [fs1, body1, disp] = await text('bob', `${F}/versions/${v1.id}/file?download=1`);
  ok('version 1 can be downloaded, as it was', fs1 === 200 && body1 === 'version one', body1);
  ok('…named with its archive time', /Budget%20\d{4}-\d{2}-\d{2}%20\d{4}\.txt|Budget \d{4}-\d{2}-\d{2} \d{4}\.txt/.test(disp), disp);

  // ── Restore, and check-outs in the way
  [s] = await call('bob', 'POST', `${F}/checkout`);
  ok('Bob checks it out', s === 200);
  [s, j] = await call('ann', 'POST', `${F}/versions/${v1.id}/restore`);
  ok('Ann can’t restore while Bob has it', s === 409, j?.error);
  [s, j] = await call('ann', 'DELETE', `${F}/checkout`);
  ok('Ann can’t release Bob’s check-out', s === 403, j?.error);
  [s] = await call('chair', 'DELETE', `${F}/checkout`);
  ok('the Society Admin releases it', s === 200);
  [s, j] = await call('ann', 'POST', `${F}/versions/${v1.id}/restore`);
  ok('Ann restores version 1 (as version 3)', s === 200 && j?.version === 3, JSON.stringify(j));
  [, cur] = await text('bob', `${F}/file`);
  ok('the current file is version 1’s text again', cur === 'version one', cur);
  [s, j] = await call('bob', 'GET', `${F}/versions`);
  ok('versions 1 and 2 are both in the archive', j?.versions?.map(v => v.version).join(',') === '2,1', j?.versions?.map(v => v.version).join(','));
  ok('the note says it was restored', j?.document?.version_note === 'Restored version 1', j?.document?.version_note);
  const onDisk = filesOnDisk(soc);
  ok('each version keeps its own file (3 on disk)', onDisk === 3, onDisk);

  // ── Deleting versions: Society Admins only
  const v2 = j.versions.find(v => v.version === 2);
  [s] = await call('bob', 'DELETE', `${F}/versions/${v2.id}`);
  ok('a member can’t delete an older version', s === 403);
  [s] = await call('chair', 'DELETE', `${F}/versions/${v2.id}`);
  ok('the Society Admin deletes version 2', s === 200);
  ok('…and its file is gone', filesOnDisk(soc) === 2, filesOnDisk(soc));

  // ── A note: saves are archived; whoever has it checked out can edit it
  [s, j] = await call('ann', 'POST', D, { kind: 'note', title: 'Minutes', body: '<p>draft one</p>' });
  const note = j?.id, N = `${D}/${note}`;
  ok('Ann writes a note', s === 201 && !!note, s);
  [s] = await call('bob', 'PATCH', N, { body: '<p>bob edit</p>' });
  ok('Bob can’t edit Ann’s note without checking it out', s === 403);
  [s] = await call('bob', 'POST', `${N}/checkout`);
  ok('Bob checks the note out', s === 200);
  [s, j] = await call('ann', 'PATCH', N, { body: '<p>ann edit</p>' });
  ok('Ann (the author) can’t edit it while Bob has it', s === 409, j?.error);
  [s] = await call('bob', 'PATCH', N, { body: '<p>draft two</p>' });
  ok('Bob saves the note', s === 200);
  [s, j] = await call('bob', 'PATCH', N, { folderId: 'root' });
  ok('…but can’t move it (not the author or an admin)', s === 403);
  [s, j] = await call('bob', 'POST', `${N}/checkin`, { release: true, note: 'Tidied' });
  ok('Bob checks the note in', s === 200, j?.error);
  [s, j] = await call('ann', 'GET', `${N}/versions`);
  ok('the note’s first draft is archived, checked in by Bob', j?.versions?.length === 1 && j?.document?.checked_in_by === 'VERIFY-bob-TEST' && j?.document?.version === 2,
    JSON.stringify({ n: j?.versions?.length, by: j?.document?.checked_in_by, v: j?.document?.version }));
  [s, j] = await call('ann', 'GET', `${N}/versions/${j.versions[0].id}`);
  ok('the archived draft can be read', j?.version?.body === '<p>draft one</p>', j?.version?.body);

  // ── Encrypted at rest (a private Society): the archive too
  const { rows: [enc] } = await pool.query('SELECT file_name, title FROM document_versions WHERE document_id = $1 LIMIT 1', [doc]);
  ok('archived names are stored encrypted', !!enc && !/Budget/.test(enc.file_name ?? '') && !/Budget/.test(enc.title ?? ''), (enc?.file_name ?? '').slice(0, 12));

  // ── Deleting a document takes its archive with it
  [s] = await call('ann', 'DELETE', F);
  ok('Ann deletes the file', s === 200);
  const { rows: [left] } = await pool.query('SELECT count(*)::int AS n FROM document_versions WHERE document_id = $1', [doc]);
  ok('its archived versions are removed', left.n === 0, left.n);
  ok('…and no files are left behind', filesOnDisk(soc) === 0, filesOnDisk(soc));
} catch (e) {
  failures++;
  console.error('ERROR', e);
} finally {
  const ids = Object.values(U).map(u => u.id);
  await pool.query('DELETE FROM customer_roles WHERE user_id = ANY($1::text[]) OR tenant_id = $2', [ids, soc ?? -1]);
  await pool.query('DELETE FROM customer_members WHERE user_id = ANY($1::text[]) OR customer_id = $2', [ids, soc ?? -1]);
  if (soc) {
    await pool.query('DELETE FROM documents WHERE customer_id = $1', [soc]);
    await pool.query('DELETE FROM customers WHERE id = $1', [soc]);
    fs.rmSync(path.join(STORE, String(soc)), { recursive: true, force: true });
  }
  await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [ids]);
  await pool.end();
  console.log(failures ? `\n${failures} FAILED` : '\nAll passed');
  process.exitCode = failures ? 1 : 0;
}
