#!/usr/bin/env node
// Copy one Society (e.g. the Demo Society) from the LIVE database into STAGING.
//
//   cd ~/debate-report-staging
//   node scripts/staging-copy-society.mjs 2            # dry run: shows what would be copied
//   node scripts/staging-copy-society.mjs 2 --apply    # copy it
//
// What it copies: the Society row and every row that belongs to it, found by following
// foreign keys down from it (discussions -> posts -> reactions, projects -> tasks, ...),
// plus the users those rows mention and the Society's files.
// What it does to keep live data out of staging:
//   - Links to anything outside the Society (another Society's rows) are cleared, or the
//     row is skipped when the link can't be empty.
//   - Users are copied without passkeys, Stripe ids, password or recovery words, and
//     without email unless it's in KEEP_EMAILS. Every other email-ish value is cleared.
//   - Private-Society encryption: the Society's data key is unwrapped with the LIVE master
//     key and re-wrapped with the STAGING master key, so staging never holds live's key.
// Live is opened read-only. Staging must be named *staging*.
// Options:
//   Every copied user gets new staging-only recovery words, printed once at the end.
//   --keep-email <a>   keep this email address (repeatable)

import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const args = process.argv.slice(2);
const societyId = Number(args[0]);
const APPLY = args.includes('--apply');
const opt = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const KEEP_EMAILS = new Set(opt('--keep-email').map((e) => e.toLowerCase()));
if (!Number.isInteger(societyId) || societyId <= 0) {
  console.error('usage: node scripts/staging-copy-society.mjs <societyId> [--apply] [--keep-email <addr>]');
  process.exit(1);
}

// ── Connections ─────────────────────────────────────────────────────────────
const HOME = os.homedir();
const LIVE_DIR = process.env.LIVE_DIR || path.join(HOME, 'debate-report');
const STG_DIR = process.cwd();
function envOf(file) {
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}
const liveEnv = envOf(path.join(LIVE_DIR, '.env.production.local'));
const stgEnv = envOf(path.join(STG_DIR, '.env.production.local'));
if (!/staging/.test(stgEnv.DATABASE_URL || '') || stgEnv.DATABASE_URL === liveEnv.DATABASE_URL) {
  console.error('Refusing: run this from the staging checkout (its DATABASE_URL must name the staging database).');
  process.exit(1);
}
const live = new pg.Client({ connectionString: liveEnv.DATABASE_URL, options: '-c default_transaction_read_only=on' });
const stg = new pg.Client({ connectionString: stgEnv.DATABASE_URL });
await live.connect();
await stg.connect();

// ── Schema (from live; staging has the same schema) ─────────────────────────
const q = async (c, sql, p) => (await c.query(sql, p)).rows;
const tables = (await q(live, `SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relkind='r'`)).map((r) => r.t);
const cols = {};      // table -> [{name, nullable, generated}]
for (const r of await q(live, `SELECT table_name t, column_name c, is_nullable='YES' n, is_generated='ALWAYS' OR generation_expression IS NOT NULL g
  FROM information_schema.columns WHERE table_schema='public' ORDER BY ordinal_position`)) {
  (cols[r.t] ??= []).push({ name: r.c, nullable: r.n, generated: r.g });
}
const pk = {};        // table -> [cols]
for (const r of await q(live, `SELECT k.conrelid::regclass::text t, array_agg(a.attname::text ORDER BY x.i) cs
  FROM pg_constraint k CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY x(n,i)
  JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=x.n
  WHERE k.contype='p' AND k.connamespace='public'::regnamespace GROUP BY 1,k.oid`)) pk[r.t] = r.cs;
const fks = await q(live, `SELECT k.conname name, k.conrelid::regclass::text child, k.confrelid::regclass::text parent,
    array_agg(ca.attname::text ORDER BY x.i) ccols, array_agg(pa.attname::text ORDER BY x.i) pcols
  FROM pg_constraint k CROSS JOIN LATERAL unnest(k.conkey, k.confkey) WITH ORDINALITY x(c,p,i)
  JOIN pg_attribute ca ON ca.attrelid=k.conrelid AND ca.attnum=x.c
  JOIN pg_attribute pa ON pa.attrelid=k.confrelid AND pa.attnum=x.p
  WHERE k.contype='f' AND k.connamespace='public'::regnamespace GROUP BY k.oid,1,2,3`);
const isNullable = (t, c) => cols[t].find((x) => x.name === c)?.nullable;

// ── Collect rows (as jsonb, which round-trips every type) ───────────────────
const rows = new Map();   // table -> Map(key -> row object)
const keyOf = (t, r) => JSON.stringify((pk[t] ?? cols[t].map((c) => c.name)).map((c) => r[c]));
function add(t, list) {
  const m = rows.get(t) ?? new Map();
  rows.set(t, m);
  let n = 0;
  for (const r of list) { const k = keyOf(t, r); if (!m.has(k)) { m.set(k, r); n++; } }
  return n;
}
const fetchWhere = async (t, where, params) =>
  (await q(live, `SELECT to_jsonb(x) j FROM "${t}" x WHERE ${where}`, params)).map((r) => r.j);

// 1. The Society, and every row with its id in an FK to customers or a customer_id/society_id column
add('customers', await fetchWhere('customers', 'id = $1', [societyId]));
const seedCols = new Set();
for (const f of fks) if (f.parent === 'customers' && f.ccols.length === 1) seedCols.add(`${f.child}.${f.ccols[0]}`);
for (const t of tables) for (const c of cols[t]) if (['customer_id', 'society_id'].includes(c.name)) seedCols.add(`${t}.${c.name}`);
for (const tc of seedCols) {
  const [t, c] = tc.split('.');
  if (t === 'customers') continue;
  add(t, await fetchWhere(t, `"${c}"::text = $1::text`, [String(societyId)]));
}

// 2. Downward: children of included rows (never from users, so nobody's other activity comes along)
for (let changed = true; changed;) {
  changed = false;
  for (const f of fks) {
    if (f.parent === 'users' || f.child === 'users' || !rows.get(f.parent)?.size) continue;
    const vals = [...rows.get(f.parent).values()].map((r) => f.pcols.map((c) => r[c]));
    if (f.ccols.length !== 1) continue;   // composite FKs: rare, handled by the upward check
    const ids = [...new Set(vals.map((v) => v[0]).filter((v) => v != null).map(String))];
    if (!ids.length) continue;
    const got = await fetchWhere(f.child, `"${f.ccols[0]}"::text = ANY($1::text[])`, [ids]);
    if (add(f.child, got)) changed = true;
  }
}

// 2b. Drop rows that belong to a different Society (reached only through a link to this one)
const otherSociety = {};
for (const tc of seedCols) {
  const [t, c] = tc.split('.');
  const m = rows.get(t);
  if (!m || t === 'customers') continue;
  for (const [k, r] of [...m]) if (r[c] != null && String(r[c]) !== String(societyId)) {
    m.delete(k); otherSociety[t] = (otherSociety[t] ?? 0) + 1;
  }
}

// 3. Users mentioned anywhere in the copied rows
const allUsers = await q(live, 'SELECT id::text id FROM users');
const blob = JSON.stringify([...rows.values()].flatMap((m) => [...m.values()]));
const userIds = allUsers.map((u) => u.id).filter((id) => blob.includes(id));
add('users', await fetchWhere('users', 'id::text = ANY($1)', [userIds]));

// 4. Upward: every FK must point at a copied row or one already in staging; otherwise clear it or skip the row
const existsInStaging = new Map();   // "table|col|value" -> bool
async function parentExists(f, vals) {
  const pm = rows.get(f.parent);
  if (pm) for (const r of pm.values()) if (f.pcols.every((c, i) => String(r[c]) === String(vals[i]))) return true;
  const k = `${f.parent}|${f.pcols}|${vals}`;
  if (!existsInStaging.has(k)) {
    const where = f.pcols.map((c, i) => `"${c}"::text = $${i + 1}::text`).join(' AND ');
    existsInStaging.set(k, (await q(stg, `SELECT 1 FROM "${f.parent}" WHERE ${where} LIMIT 1`, vals.map(String))).length > 0);
  }
  return existsInStaging.get(k);
}
const cleared = {}, skipped = {};
for (let changed = true; changed;) {
  changed = false;
  for (const f of fks) {
    const m = rows.get(f.child);
    if (!m) continue;
    for (const [k, r] of [...m]) {
      const vals = f.ccols.map((c) => r[c]);
      if (vals.some((v) => v == null)) continue;
      if (await parentExists(f, vals)) continue;
      if (f.ccols.every((c) => isNullable(f.child, c))) {
        for (const c of f.ccols) r[c] = null;
        cleared[`${f.child}.${f.ccols}`] = (cleared[`${f.child}.${f.ccols}`] ?? 0) + 1;
      } else {
        m.delete(k);
        skipped[f.child] = (skipped[f.child] ?? 0) + 1;
      }
      changed = true;
    }
  }
}

// 5. Scrub personal data
const SCRUB_USER = ['password_hash', 'access_code', 'stripe_customer_id', 'stripe_sub_id', 'stripe_sub_status',
  'stripe_price_id', 'stripe_period_end', 'user_mobile', 'email_verify_hash', 'nostr_npub'];
for (const u of rows.get('users')?.values() ?? []) {
  for (const c of SCRUB_USER) if (c in u) u[c] = null;
}
let emailsCleared = 0;
for (const [t, m] of rows) {
  const emailCols = cols[t].filter((c) => /email/i.test(c.name) && !/(_at|_hash|reminders|verified)$/.test(c.name));
  for (const r of m.values()) for (const c of emailCols) {
    const v = r[c.name];
    if (typeof v === 'string' && v && !KEEP_EMAILS.has(v.toLowerCase())) {
      r[c.name] = c.nullable ? null : `removed-${crypto.randomBytes(4).toString('hex')}@example.invalid`;
      emailsCleared++;
    }
  }
}
if (rows.get('customers')) for (const r of rows.get('customers').values()) r.stripe_customer_id = null;
// Never copy these even if reached: credentials, sessions, push endpoints, raw logs
for (const t of ['passkeys', 'sso_tokens', 'push_subscriptions', 'user_sealed_passkeys', 'master_key_log',
  'master_key_state', 'billing_events', 'billing_subscriptions', 'ai_usage_log', 'ai_calls', 'calendar_feeds']) {
  if (rows.get(t)?.size) { skipped[t] = (skipped[t] ?? 0) + rows.get(t).size; rows.delete(t); }
}

// ── Report ──────────────────────────────────────────────────────────────────
const summary = [...rows].filter(([, m]) => m.size).map(([t, m]) => [t, m.size]).sort();
console.log(`Society ${societyId}: ${rows.get('customers')?.size ? [...rows.get('customers').values()][0].name : 'NOT FOUND'}`);
for (const [t, n] of summary) console.log(`  ${t.padEnd(36)} ${n}`);
console.log('Users:', [...(rows.get('users')?.values() ?? [])].map((u) => u.user_handle).join(', '));
if (Object.keys(cleared).length) console.log('Links to outside the Society cleared:', cleared);
if (Object.keys(skipped).length) console.log('Rows skipped:', skipped);
if (Object.keys(otherSociety).length) console.log('Rows of other Societies left out:', otherSociety);
console.log('Email values removed:', emailsCleared);
if (!rows.get('customers')?.size) process.exit(1);

// Files: the Society's document folder and any /uploads/... file its rows mention
const liveDocs = liveEnv.DOCUMENTS_DIR || path.join(LIVE_DIR, 'storage', 'documents');
const stgDocs = stgEnv.DOCUMENTS_DIR || path.join(STG_DIR, 'storage', 'documents');
const blob2 = JSON.stringify([...rows.values()].flatMap((m) => [...m.values()]));
const uploads = [...new Set(blob2.match(/\/uploads\/[A-Za-z0-9_\-./]+/g) ?? [])]
  .filter((p) => !p.includes('..') && fs.existsSync(path.join(LIVE_DIR, 'public', p)));
const docDir = path.join(liveDocs, String(societyId));
console.log(`Files: ${uploads.length} uploads, documents folder ${fs.existsSync(docDir) ? 'present' : 'none'}`);

if (!APPLY) { console.log('\nDry run. Add --apply to copy.'); await live.end(); await stg.end(); process.exit(0); }

if ((await q(stg, 'SELECT 1 FROM customers WHERE id = $1', [societyId])).length) {
  console.error(`Staging already has Society ${societyId}. Rebuild the staging database first.`);
  process.exit(1);
}

// ── Master keys ─────────────────────────────────────────────────────────────
const fingerprint = (key) => crypto.createHmac('sha256', key).update('new.vote society master key v1').digest('hex').slice(0, 32);
const seal = (key, plain) => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
};
const open = (key, blob) => {
  const d = crypto.createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
  d.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([d.update(blob.subarray(28)), d.final()]);
};
const readKey = (f) => { const k = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'base64'); if (k.length !== 32) throw new Error(`bad key ${f}`); return k; };
const liveKeyFile = liveEnv.SOCIETY_KEY_FILE || path.join(HOME, '.newvote', 'society-master.key');
const stgKeyFile = stgEnv.SOCIETY_KEY_FILE;
if (!stgKeyFile || path.resolve(stgKeyFile) === path.resolve(liveKeyFile)) {
  console.error('Refusing: staging .env.production.local must set SOCIETY_KEY_FILE to its own key file.');
  process.exit(1);
}
if (!fs.existsSync(stgKeyFile)) {
  fs.mkdirSync(path.dirname(stgKeyFile), { recursive: true, mode: 0o700 });
  fs.writeFileSync(stgKeyFile, crypto.randomBytes(32).toString('base64') + '\n', { mode: 0o600 });
  console.log('Created staging master key', stgKeyFile);
}
const stgKey = readKey(stgKeyFile);
const sk = rows.get('society_keys');
if (sk?.size) {
  const liveKey = readKey(liveKeyFile);
  for (const r of sk.values()) r.wrapped_key = seal(stgKey, open(liveKey, Buffer.from(r.wrapped_key, 'base64'))).toString('base64');
  console.log('Re-wrapped the Society key for staging');
}

// Staging-only recovery words for every copied user (an account needs one way in: users_has_auth)
const printed = [];
{
  const { RECOVERY_WORDS } = await import(path.join(STG_DIR, 'lib', 'recoveryWords.ts')).catch(() => ({}));
  const words = RECOVERY_WORDS ?? fs.readFileSync(path.join(STG_DIR, 'lib', 'recoveryWords.ts'), 'utf8').match(/'([a-z ]{1000,})'/)[1].split(' ');
  for (const u of rows.get('users')?.values() ?? []) {
    const phrase = Array.from({ length: 4 }, () => words[crypto.randomInt(words.length)]).join('-');
    u.access_code = await bcrypt.hash(phrase.split('-').join(' '), 12);
    printed.push([u.user_handle, phrase]);
  }
}

// ── Insert: parents first (by NOT NULL FKs); nullable FKs filled in afterwards ─
const order = [];
const deps = (t) => fks.filter((f) => f.child === t && f.parent !== t && rows.get(f.parent)?.size
  && !f.ccols.every((c) => isNullable(t, c))).map((f) => f.parent);
const seen = new Set(), stack = new Set();
const visit = (t) => {
  if (seen.has(t)) return;
  if (stack.has(t)) throw new Error(`cycle through ${t}`);
  stack.add(t); for (const p of deps(t)) visit(p); stack.delete(t);
  seen.add(t); order.push(t);
};
for (const [t, m] of rows) if (m.size) visit(t);

const later = [];   // [table, pkObj, {col: value}]
await stg.query('BEGIN');
try {
  for (const t of order) {
    const insCols = cols[t].filter((c) => !c.generated).map((c) => c.name);
    const nullableFkCols = pk[t] ? [...new Set(fks.filter((f) => f.child === t && f.ccols.every((c) => isNullable(t, c))).flatMap((f) => f.ccols))] : [];
    for (const r of rows.get(t).values()) {
      const first = { ...r };
      const fill = {};
      for (const c of nullableFkCols) if (first[c] != null) { fill[c] = first[c]; first[c] = null; }
      const colList = insCols.map((c) => `"${c}"`).join(',');
      await stg.query(`INSERT INTO "${t}" (${colList}) SELECT ${colList} FROM jsonb_populate_record(null::"${t}", $1)`, [first]);
      if (Object.keys(fill).length) later.push([t, Object.fromEntries(pk[t].map((c) => [c, r[c]])), fill]);
    }
  }
  for (const [t, key, fill] of later) {
    const set = Object.keys(fill).map((c) => `"${c}" = v."${c}"`).join(',');
    const where = Object.keys(key).map((c) => `"${t}"."${c}" = v."${c}"`).join(' AND ');
    await stg.query(`UPDATE "${t}" SET ${set} FROM jsonb_populate_record(null::"${t}", $1) v WHERE ${where}`, [{ ...key, ...fill }]);
  }
  // Sequences behind any serial/identity columns
  for (const t of order) for (const c of cols[t]) {
    const [{ s }] = await q(stg, 'SELECT pg_get_serial_sequence($1, $2) s', [`public."${t}"`, c.name]);
    if (s) await stg.query(`SELECT setval($1, GREATEST((SELECT COALESCE(max("${c.name}"),0) FROM "${t}"), 1))`, [s]);
  }
  await stg.query(`INSERT INTO master_key_state (id, fingerprint) VALUES (true, $1)
    ON CONFLICT (id) DO UPDATE SET fingerprint = EXCLUDED.fingerprint, updated_at = now()`, [fingerprint(stgKey)]);
  await stg.query('COMMIT');
} catch (e) {
  await stg.query('ROLLBACK');
  console.error('Failed, nothing was written:', e.message);
  process.exit(1);
}

// Files
for (const p of uploads) {
  const dst = path.join(STG_DIR, 'public', p);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(LIVE_DIR, 'public', p), dst);
}
if (fs.existsSync(docDir)) fs.cpSync(docDir, path.join(stgDocs, String(societyId)), { recursive: true });

console.log(`\nCopied ${summary.reduce((a, [, n]) => a + n, 0)} rows and ${uploads.length} files.`);
for (const [h, p] of printed) console.log(`Staging login for ${h}: recovery words  ${p}`);
console.log('Restart staging so it picks up the key: pm2 restart debate-report-staging --update-env');
await live.end();
await stg.end();
