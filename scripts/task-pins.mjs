// Task pins, against the running app (localhost:3004): personal, only on tasks you can see.
// Creates its own VERIFY-* Society and users, and removes them at the end.
//
//   cd ~/debate-report && node scripts/task-pins.mjs

import fs from 'fs';
import pg from 'pg';
import { SignJWT } from 'jose';

const env = ['.env.local', '.env.production.local', '.env'].filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
const get = k => [...env.matchAll(new RegExp('^' + k + '=["\']?([^"\'\\n]+)', 'mg'))].map(m => m[1]).at(-1);
const pool = new pg.Pool({ connectionString: get('DATABASE_URL') });
const B = process.env.BASE_URL ?? 'http://localhost:3004';
const U = {};
let failures = 0;
const ok = (label, cond, detail = '') => { if (!cond) failures++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${detail !== '' ? `  (${detail})` : ''}`); };

async function user(n) {
  const { rows: [u] } = await pool.query(
    `INSERT INTO users (user_handle, user_tier, user_plan, access_code, is_sys_admin) VALUES ($1, 'debater', 'free', 'x-' || $1, false) RETURNING id`,
    [`VERIFY-${n}-TEST`]);
  U[n] = { id: u.id, tok: await new SignJWT({ sub: u.id, handle: `VERIFY-${n}-TEST`, isSysAdmin: false, isScotparlMod: false, tier: 'debater', plan: 'free', customerAdminTenants: [], topicOwnerTenants: [] })
    .setProtectedHeader({ alg: 'HS256' }).setExpirationTime('1h').sign(new TextEncoder().encode(get('JWT_SECRET'))) };
}
const call = async (who, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { 'Content-Type': 'application/json', ...(who ? { Cookie: 'dr_session=' + U[who].tok } : {}) }, body: body && JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch { /* not JSON */ } return [r.status, j];
};

let soc;
try {
  for (const n of ['ann', 'bob', 'out']) await user(n);
  soc = (await pool.query(`INSERT INTO customers (name, subdomain, status, visibility) VALUES ('VERIFY Pins Soc', 'verify-pins-soc', 'active', 'apply') RETURNING id`)).rows[0].id;
  for (const n of ['ann', 'bob']) await pool.query('INSERT INTO customer_members (customer_id, user_id) VALUES ($1, $2)', [soc, U[n].id]);
  const T = `/api/societies/${soc}/tasks`;

  let [s, j] = await call('ann', 'POST', T, { name: 'Private one' });
  const priv = j?.id;
  [s, j] = await call('ann', 'POST', T, { name: 'Shared one', sharedAll: true });
  const shared = j?.id;
  ok('Ann adds two tasks', !!priv && !!shared, s);

  [s, j] = await call('ann', 'POST', `${T}/pins`, { taskId: priv, pinned: true });
  ok('Ann pins her private task', s === 200 && j?.pinned === true, j?.error);
  [s, j] = await call('ann', 'POST', `${T}/pins`, { taskId: shared });
  ok('Ann pins the shared task', s === 200, j?.error);
  [s, j] = await call('ann', 'POST', `${T}/pins`, { taskId: shared });
  ok('Pinning twice is fine', s === 200, j?.error);
  [s, j] = await call('ann', 'GET', T);
  const pin = id => j?.tasks?.find(t => t.id === id)?.pinned;
  ok('Ann’s list shows both pinned', pin(priv) === true && pin(shared) === true);

  [s, j] = await call('bob', 'GET', T);
  ok('Bob sees the shared task unpinned (pins are personal)', pin(shared) === false && pin(priv) === undefined, JSON.stringify(j?.tasks?.map(t => [t.name, t.pinned])));
  [s, j] = await call('bob', 'POST', `${T}/pins`, { taskId: priv });
  ok('Bob can’t pin Ann’s private task', s === 404, s);
  [s, j] = await call('bob', 'POST', `${T}/pins`, { taskId: shared });
  ok('Bob can pin the shared task', s === 200, j?.error);
  [s, j] = await call('out', 'POST', `${T}/pins`, { taskId: shared });
  ok('A non-member can’t pin', [403, 404].includes(s), s);
  [s, j] = await call(null, 'POST', `${T}/pins`, { taskId: shared });
  ok('Logged out can’t pin', [401, 404].includes(s), s);
  [s, j] = await call('ann', 'POST', `${T}/pins`, { taskId: 'nope' });
  ok('A bad id is refused', s === 400, s);
  [s, j] = await call('ann', 'POST', `${T}/pins`, { projectTaskId: '00000000-0000-0000-0000-000000000000' });
  ok('An unknown project task is refused', s === 404, s);

  [s, j] = await call('ann', 'POST', `${T}/pins`, { taskId: shared, pinned: false });
  ok('Ann unpins the shared task', s === 200 && j?.pinned === false, j?.error);
  [s, j] = await call('ann', 'GET', T);
  ok('…it shows unpinned for Ann', pin(shared) === false && pin(priv) === true);
  [s, j] = await call('bob', 'GET', T);
  ok('…and stays pinned for Bob', pin(shared) === true);

  await call('ann', 'DELETE', `${T}/${priv}`);
  const { rows: [n] } = await pool.query('SELECT count(*)::int AS n FROM task_pins WHERE user_id = $1', [U.ann.id]);
  ok('Pins table holds only live pins', n.n <= 1, n.n);
} finally {
  const ids = Object.values(U).map(u => u.id);
  await pool.query('DELETE FROM customer_members WHERE user_id = ANY($1::text[]) OR customer_id = $2', [ids, soc ?? -1]);
  if (soc) await pool.query('DELETE FROM customers WHERE id = $1', [soc]);
  await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [ids]);
  const { rows: [left] } = await pool.query('SELECT count(*)::int AS n FROM task_pins x LEFT JOIN users u ON u.id = x.user_id WHERE u.id IS NULL');
  await pool.end();
  console.log(failures ? `\n${failures} FAILED` : `\nAll passed (orphan pins: ${left.n})`);
  process.exitCode = failures ? 1 : 0;
}
