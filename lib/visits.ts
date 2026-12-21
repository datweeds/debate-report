// Page visits, counted without cookies (see db/migrations/125_page_visits.sql).
// A visitor is a code made from their IP address and browser with a random secret
// for the day. Secrets and codes are deleted once the day is over, so a visitor can't
// be followed from one day to the next, and only daily totals per page are kept.
// Addresses are stored as page patterns: ids and secret tokens are blanked, and a
// private Society's name is never recorded. Server-only.
import crypto from 'crypto';
import pool from './db';

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|embedly|whatsapp|telegram|discord|skype|curl|wget|python|node-fetch|axios|go-http|java\//i;
export const isBot = (ua: string) => !ua || BOT.test(ua);

const today = () => new Date().toISOString().slice(0, 10);   // UTC

// Today's secret: made once, shared by every server process; yesterday's is deleted
let current: { day: string; salt: string } | null = null;
async function salt(): Promise<{ day: string; salt: string }> {
  const day = today();
  if (current?.day === day) return current;
  await pool.query('INSERT INTO visit_salts (day, salt) VALUES ($1, $2) ON CONFLICT (day) DO NOTHING', [day, crypto.randomBytes(32).toString('hex')]);
  const { rows: [r] } = await pool.query('SELECT salt FROM visit_salts WHERE day = $1', [day]);
  await pool.query('DELETE FROM visit_salts WHERE day < $1', [day]);
  await pool.query('DELETE FROM visit_marks WHERE day < $1', [day]);
  current = { day, salt: r.salt };
  return current;
}

// ── Page patterns ──
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Pages whose address holds a secret or an id: the segment is replaced by its label
const SECRET: Record<string, string> = { guest: '[token]', join: '[token]', s: '[token]', l: '[token]', 'verify-contact': '[token]', 'verify-email': '[token]' };

const publicCache = new Map<string, { ok: boolean; at: number }>();
async function isPublicSociety(ref: string): Promise<boolean> {
  const hit = publicCache.get(ref);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.ok;
  const { rows } = await pool.query(
    `SELECT 1 FROM customers WHERE (subdomain = $1 OR id::text = $1) AND visibility = 'public' LIMIT 1`, [ref]);
  if (publicCache.size > 5000) publicCache.clear();
  publicCache.set(ref, { ok: rows.length > 0, at: Date.now() });
  return rows.length > 0;
}

/** The page's pattern, safe to keep: '/society/demo/polls/[id]', '/join/[token]'. Null if it isn't a page address. */
export async function pagePattern(raw: string): Promise<string | null> {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.length > 500) return null;
  const path = raw.split(/[?#]/)[0];
  const segs = path.split('/').filter(Boolean).slice(0, 5).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  if (segs[0] === 'api' || segs[0] === '_next') return null;
  const out = segs.map(s =>
    UUID.test(s) ? '[id]' : /^\d+$/.test(s) ? '[n]' : /^[a-z0-9][a-z0-9._-]{0,59}$/i.test(s) && !/\d.*\d.*\d.*\d/.test(s) ? s.toLowerCase() : '[x]');
  if (segs.length > 1 && SECRET[segs[0]]) out[1] = SECRET[segs[0]];
  if (segs[0] === 'blog' && segs[1] && /^[a-z0-9-]{1,100}$/i.test(segs[1])) out[1] = segs[1].toLowerCase();   // public posts
  if (segs[0] === 'society' && segs[1]) out[1] = await isPublicSociety(segs[1].toLowerCase()) ? segs[1].toLowerCase() : '[private]';
  return '/' + out.join('/');
}

/** Where they came from: a campaign tag, or another site's name. Null for none, or for new.vote itself. */
export function sourceOf(referrer: unknown, utm: unknown, ownHost: string): string | null {
  if (typeof utm === 'string' && /^[a-z0-9._ -]{1,40}$/i.test(utm.trim())) return `utm:${utm.trim().toLowerCase()}`;
  if (typeof referrer !== 'string' || !referrer) return null;
  try {
    const h = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
    if (!h || h === ownHost.replace(/^www\./, '') || h.endsWith('new.vote')) return null;
    return h === 't.co' ? 'x.com' : h.replace(/^(m|l|lm)\./, '');
  } catch { return null; }
}

/** Count one page view. */
export async function countVisit(v: { path: string; ip: string; ua: string; signedIn: boolean; source: string | null }) {
  const { day, salt: s } = await salt();
  const visitor = crypto.createHmac('sha256', s).update(`${v.ip}|${v.ua}`).digest('hex').slice(0, 24);
  // New to the site today / to this page today?
  const { rows: marks } = await pool.query(
    `INSERT INTO visit_marks (day, path, visitor) SELECT $1, p, $3 FROM unnest($2::text[]) p
     ON CONFLICT DO NOTHING RETURNING path`, [day, ['*', v.path, ...(v.source ? [`src:${v.source}`] : [])], visitor]);
  const fresh = new Set(marks.map(m => m.path));
  await pool.query(
    `INSERT INTO page_visits_daily (day, path, views, visitors, signed_in_views)
     SELECT $1, p.path, 1, p.new::int, $4::int FROM unnest($2::text[], $3::boolean[]) AS p(path, new)
     ON CONFLICT (day, path) DO UPDATE SET views = page_visits_daily.views + 1,
       visitors = page_visits_daily.visitors + EXCLUDED.visitors, signed_in_views = page_visits_daily.signed_in_views + EXCLUDED.signed_in_views`,
    [day, ['*', v.path], [fresh.has('*'), fresh.has(v.path)], v.signedIn ? 1 : 0]);
  if (v.source && fresh.has(`src:${v.source}`)) {
    await pool.query(
      `INSERT INTO visit_sources_daily (day, source, visitors) VALUES ($1, $2, 1)
       ON CONFLICT (day, source) DO UPDATE SET visitors = visit_sources_daily.visitors + 1`, [day, v.source]);
  }
}
