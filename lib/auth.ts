import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';

const COOKIE_NAME = 'dr_session';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function jwtSecret() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET not set');
  return new TextEncoder().encode(s);
}

export interface SessionPayload {
  sub: string;
  handle: string;
  isSysAdmin: boolean;
  isScotparlMod: boolean;
  tier: string;
  plan: string; // 'free' | 'paid'
  customerAdminTenants: number[]; // tenant IDs where this user is CustomerAdmin
  topicOwnerTenants: number[];    // tenant IDs where this user owns at least one topic
}

export const hashPassword  = (pw: string)   => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, h: string) => bcrypt.compare(pw, h);

// Recovery words: four random words from EFF's list of 7,776 (about 51 bits), e.g.
// "maple-river-candle-orbit". Typed in any case, with spaces or hyphens. Accounts made
// before 1 Dec 2026 may still have an old 16-character code (XXXX-XXXX-XXXX-XXXX), which keeps working.
export async function generateAccessCode(): Promise<string> {
  // Loaded only here, so the list stays out of the sign-in check that runs on every request
  const { RECOVERY_WORDS } = await import('./recoveryWords');
  const n = RECOVERY_WORDS.length;
  const limit = Math.floor(0x100000000 / n) * n;   // without bias (rejection sampling)
  const b = new Uint32Array(1);
  const pick = () => { do crypto.getRandomValues(b); while (b[0] >= limit); return RECOVERY_WORDS[b[0] % n]; };
  return [pick(), pick(), pick(), pick()].join('-');
}

const wordsForm  = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean).join(' ');
const legacyForm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const hashAccessCode = (code: string) => bcrypt.hash(wordsForm(code), 12);
export async function verifyAccessCode(code: string, hash: string): Promise<boolean> {
  const w = wordsForm(code);
  if (w.split(' ').length === 4 && await bcrypt.compare(w, hash)) return true;
  const old = legacyForm(code);   // an old code, as it was stored (no dashes, capitals)
  return old.length === 16 && bcrypt.compare(old, hash);
}

export async function createToken(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(jwtSecret());
}

export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

// Sessions are signed tokens that last a week, so a deleted or suspended
// account is turned away here too. Checked at most once a minute per account.
const STATUS_TTL = 60_000;
const statusCache = new Map<string, { active: boolean; at: number }>();

async function stillActive(s: SessionPayload | null): Promise<SessionPayload | null> {
  if (!s?.sub) return s;
  const hit = statusCache.get(s.sub);
  if (hit && Date.now() - hit.at < STATUS_TTL) return hit.active ? s : null;
  try {
    const { default: pool } = await import('./db');
    const { rows: [u] } = await pool.query('SELECT user_status FROM users WHERE id = $1', [s.sub]);
    const active = u?.user_status === 'active';
    if (statusCache.size > 10_000) statusCache.clear();
    statusCache.set(s.sub, { active, at: Date.now() });
    return active ? s : null;
  } catch {
    return s;   // the database being briefly unreachable shouldn't sign everyone out
  }
}

/** Sign an account out everywhere straight away (it's been deleted or suspended). */
export function forgetSessionsOf(userId: string) {
  statusCache.set(userId, { active: false, at: Date.now() });
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return stillActive(await verifyToken(token));
}

export async function getSessionFromRequest(req: NextRequest): Promise<SessionPayload | null> {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return stillActive(await verifyToken(token));
}

export function sessionCookie(token: string) {
  return {
    name: COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: COOKIE_MAX_AGE,
    path: '/',
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

export function clearCookie() {
  return {
    name: COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: 0,
    path: '/',
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

// ── WebAuthn challenge cookie ─────────────────────────────────

export const CHALLENGE_COOKIE = 'dr_chal';

export interface ChallengePayload {
  challenge: string;
  userId: string;
  userHandle?: string;
  email?: string;
  tier?: string;
  plan?: string;
  displayName?: string;
  bio?: string;
  inviteToken?: string;
  ageBand?: string;
  purpose?: 'add' | 'recovery';  // add: logged-in user adds a passkey; recovery: confirming before a new recovery code
}

export async function signChallengeToken(payload: ChallengePayload): Promise<string> {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('5m')
    .sign(jwtSecret());
}

export async function verifyChallengeToken(token: string): Promise<ChallengePayload | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    return payload as unknown as ChallengePayload;
  } catch {
    return null;
  }
}

export function challengeCookie(token: string) {
  return {
    name: CHALLENGE_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: 300,
    path: '/',
  };
}

export function clearChallengeCookie() {
  return {
    name: CHALLENGE_COOKIE,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: 0,
    path: '/',
  };
}
