// Society Admin obligations: what someone agrees to when they start a Society or
// become a Society Admin. Members never need an email address; running a Society
// does need a contact email that works. Raise the version when the obligations
// change: everyone agrees again before using the Society Admin tools. Server-only.
import crypto from 'node:crypto';
import pool from './db';
import { sendMemberNotice, PRODUCT_URL } from './postmark';

export const OBLIGATIONS_VERSION = 1;
export const OBLIGATIONS = [
  'Keep a confirmed email address where the new.vote team can reach you: your account email, or a contact email for the Society.',
  'Review reports and alerts within 7 days (sooner when someone under 18 is involved). Reminders come after 2 days; anything left after 7 is passed to the new.vote team.',
  'Pass anything possibly illegal to the new.vote team straight away, and follow the Society Admin procedure.',
  'Look after members’ data and young members, and keep the Society within the Terms and its own principles.',
  'Respond promptly to the new.vote team. If these obligations aren’t met, the Society may be suspended until they are.',
];

export async function hasAgreed(userId: string): Promise<boolean> {
  const { rows: [u] } = await pool.query('SELECT admin_obligations_version AS v FROM users WHERE id = $1', [userId]);
  return (u?.v ?? 0) >= OBLIGATIONS_VERSION;
}
export async function recordAgreement(userId: string) {
  await pool.query(`UPDATE users SET admin_obligations_version = $2, admin_obligations_agreed_at = now(),
                    admin_procedure_agreed_at = COALESCE(admin_procedure_agreed_at, now()) WHERE id = $1`, [userId, OBLIGATIONS_VERSION]);
}

// ── Confirming a Society's contact email ────────────────────────────────────
const tokenHash = (t: string) => crypto.createHash('sha256').update(`contact:${t}`).digest('hex');

/** Email a link to confirm the contact email (on setting or changing it, or on request). */
export async function sendContactVerification(societyId: number) {
  const { rows: [c] } = await pool.query('SELECT name, contact_email FROM customers WHERE id = $1', [societyId]);
  if (!c?.contact_email) return false;
  const token = crypto.randomBytes(24).toString('base64url');
  await pool.query('UPDATE customers SET contact_verify_hash = $2, contact_verify_sent_at = now() WHERE id = $1', [societyId, tokenHash(token)]);
  await sendMemberNotice({ to: c.contact_email, subject: `Confirm the contact email for ${c.name}`,
    text: `This address was given as the contact email for ${c.name} on new.vote. The new.vote team uses it to reach the Society's admins about reports or safety.\n\n` +
      `Confirm it here (the link works for 7 days):\n${PRODUCT_URL}/verify-contact/${token}\n\nIf this wasn't you, you can ignore this email.` });
  return true;
}
/** A new or changed contact email starts unconfirmed. */
export async function contactChanged(societyId: number) {
  await pool.query('UPDATE customers SET contact_email_verified_at = NULL, contact_verify_hash = NULL WHERE id = $1', [societyId]);
  await sendContactVerification(societyId).catch(err => console.error('[contact] verify', err));
}
export async function confirmContact(token: string) {
  if (!token || token.length > 100) return null;
  const { rows: [c] } = await pool.query(
    `UPDATE customers SET contact_email_verified_at = now(), contact_verify_hash = NULL
     WHERE contact_verify_hash = $1 AND contact_verify_sent_at > now() - interval '7 days' RETURNING id, name, subdomain`, [tokenHash(token)]);
  return c ?? null;
}

// ── Confirming an account email ─────────────────────────────────────────────
const accountHash = (t: string) => crypto.createHash('sha256').update(`account:${t}`).digest('hex');

export async function sendAccountVerification(userId: string) {
  const { rows: [u] } = await pool.query('SELECT email FROM users WHERE id = $1', [userId]);
  if (!u?.email) return false;
  const token = crypto.randomBytes(24).toString('base64url');
  await pool.query('UPDATE users SET email_verify_hash = $2, email_verify_sent_at = now() WHERE id = $1', [userId, accountHash(token)]);
  await sendMemberNotice({ to: u.email, subject: 'Confirm your email address for new.vote',
    text: `Please confirm this email address for your new.vote account (the link works for 7 days):\n${PRODUCT_URL}/verify-email/${token}\n\n` +
      `If you run Societies, the new.vote team uses it to reach you about reports or safety, unless a Society has its own contact email.\n\nIf this wasn't you, you can ignore this email.` });
  return true;
}
export async function accountEmailChanged(userId: string) {
  await pool.query('UPDATE users SET email_verified_at = NULL, email_verify_hash = NULL WHERE id = $1', [userId]);
  await sendAccountVerification(userId).catch(err => console.error('[email] verify', err));
}
export async function confirmAccountEmail(token: string) {
  if (!token || token.length > 100) return null;
  const { rows: [u] } = await pool.query(
    `UPDATE users SET email_verified_at = now(), email_verify_hash = NULL
     WHERE email_verify_hash = $1 AND email_verify_sent_at > now() - interval '7 days' RETURNING id`, [accountHash(token)]);
  return u ?? null;
}

/**
 * Where the new.vote team reaches a Society: its own contact email, or else its
 * owner's account email. With whether that address is confirmed.
 */
export async function societyContact(societyId: number): Promise<{ email: string | null; verified: boolean; source: 'society' | 'owner' | 'none' }> {
  const { rows: [c] } = await pool.query(
    `SELECT c.contact_email, c.contact_email_verified_at, u.email AS owner_email, u.email_verified_at AS owner_verified
     FROM customers c LEFT JOIN users u ON u.id = COALESCE(c.owner_id, NULLIF(c.created_by, '')::uuid)
     WHERE c.id = $1`, [societyId]);
  if (c?.contact_email) return { email: c.contact_email, verified: !!c.contact_email_verified_at, source: 'society' };
  if (c?.owner_email) return { email: c.owner_email, verified: !!c.owner_verified, source: 'owner' };
  return { email: null, verified: false, source: 'none' };
}
