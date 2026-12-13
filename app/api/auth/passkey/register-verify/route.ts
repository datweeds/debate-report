import { grantFoundingPlan } from '@/lib/foundingGrant';
import { alertSysAdminsOfSignup } from '@/lib/signupAlerts';
import { convertGuest, GUEST_COOKIE } from '@/lib/guestInvites';
import { NextRequest, NextResponse } from 'next/server';
import { isAgeBand } from '@/lib/ageBands';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import pool from '@/lib/db';
import {
  verifyChallengeToken, clearChallengeCookie,
  sessionCookie, createToken,
  generateAccessCode, hashAccessCode,
  CHALLENGE_COOKIE,
} from '@/lib/auth';

const RP_ID    = process.env.WEBAUTHN_RP_ID    || 'new.vote';
const ORIGINS  = (process.env.WEBAUTHN_ORIGIN  || 'https://new.vote').split(',').map(s => s.trim());

export async function POST(req: NextRequest) {
  const chalToken = req.cookies.get(CHALLENGE_COOKIE)?.value;
  if (!chalToken) return NextResponse.json({ error: 'Challenge expired' }, { status: 400 });

  const chal = await verifyChallengeToken(chalToken);
  if (!chal) return NextResponse.json({ error: 'Challenge expired or invalid' }, { status: 400 });

  const body = await req.json();

  let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
  try {
    verification = await verifyRegistrationResponse({
      response:          body,
      expectedChallenge: chal.challenge,
      expectedOrigin:    ORIGINS,
      expectedRPID:      RP_ID,
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 400 });
  }

  if (!verification.verified || !verification.registrationInfo) {
    return NextResponse.json({ error: 'Passkey verification failed' }, { status: 400 });
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const transports: string[] = credential.transports ?? body.response?.transports ?? [];

  // Recovery words, shown once
  const plainCode   = await generateAccessCode();
  const hashedCode  = await hashAccessCode(plainCode);

  const tier = chal.tier || 'follower';

  // Atomically create user + passkey
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const userRes = await client.query(
      `INSERT INTO users (id, user_handle, email, user_tier, user_plan, access_code, user_full_name, user_bio, terms_agreed, date_activated, age_band, sensitive_consent_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, NOW(), $9, NOW())
       RETURNING id, user_handle, is_sys_admin, user_tier, user_plan`,
      [
        chal.userId,
        chal.userHandle,
        chal.email || null,
        tier,
        chal.plan || 'free',
        hashedCode,
        chal.displayName || null,
        chal.bio || null,
        isAgeBand(chal.ageBand) ? chal.ageBand : null,
      ]
    );
    const user = userRes.rows[0];

    await client.query(
      `INSERT INTO passkeys
         (user_id, credential_id, public_key, counter, device_type, backed_up, transports)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        chal.userId,
        credential.id,
        Buffer.from(credential.publicKey),
        credential.counter,
        credentialDeviceType ?? null,
        credentialBackedUp ?? false,
        transports,
      ]
    );

    await client.query('COMMIT');
    // Founding members offer: Network free for life for accounts made by 31 January 2027
    await grantFoundingPlan(user.id).catch(err => console.error('[founding offer] grant', user.id, err));
    // Sys Admins hear about each new account (Admin → Users switches this off); not waited for
    void alertSysAdminsOfSignup(user.user_handle, user.id).catch(err => console.error('[signup alert]', err));

    const token = await createToken({
      sub:        user.id,
      handle:     user.user_handle,
      isSysAdmin:    user.is_sys_admin ?? false,
      isScotparlMod: user.is_scotparl_mod ?? false,
      tier:          user.user_tier,
      plan:          user.user_plan ?? 'free',
      customerAdminTenants: [],
      topicOwnerTenants:    [],
    });

    const res = NextResponse.json({ ok: true, accessCode: plainCode });
    // A guest with personal invitations in this browser joins those Societies
    await convertGuest(req.cookies.get(GUEST_COOKIE)?.value, user.id).catch(err => console.error('[guest] convert', err));
    res.cookies.set(sessionCookie(token));
    res.cookies.set(clearChallengeCookie());
    return res;
  } catch (err) {
    await client.query('ROLLBACK');
    // Duplicate handle/email race condition
    if ((err as { code?: string }).code === '23505') {
      return NextResponse.json({ error: 'Username or email already taken' }, { status: 409 });
    }
    console.error('passkey register-verify error:', err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  } finally {
    client.release();
  }
}
