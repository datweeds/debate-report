'use client';

import FoundingOfferBanner from '@/components/FoundingOfferBanner';

import { useEffect, useState, Suspense } from 'react';
import { AGE_BANDS, AGE_LABELS, UNDER_16, type AgeBand } from '@/lib/ageBands';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import { useAuth } from '@/components/AuthProvider';
import { SENSITIVE_CONSENT } from '@/lib/consent';

const BIO_MAX = 200;

function AccessCodeScreen({ code, onDone }: { code: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  function copyCode() {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="min-h-screen bg-dr-base flex items-center justify-center px-4 py-16">
      <div className="card-dr w-full max-w-md p-8 text-center">
        <div className="mb-4 flex justify-center">
          <div className="rounded-full bg-emerald-500/10 p-3">
            <svg className="h-8 w-8 text-emerald-400" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 0 1 21.75 8.25Z" />
            </svg>
          </div>
        </div>
        <h2 className="text-xl font-bold text-slate-100 mb-2">Save your recovery words</h2>
        <p className="text-sm text-slate-400 mb-5">
          Your passkey is set up. These four words are shown <strong className="text-slate-200">once only</strong>.
          Write them down or save them somewhere safe: they let you sign in if you lose your passkey device.
        </p>
        <button
          onClick={copyCode}
          className="w-full rounded-xl bg-dr-surface border border-blue-700/20 px-6 py-4 mb-2 group flex items-center justify-between hover:border-blue-500/40 transition-colors"
        >
          <p className="font-mono text-lg font-bold tracking-wide break-all text-left text-blue-300 select-all">
            {code}
          </p>
          <span className="ml-4 shrink-0 flex items-center gap-1.5 text-xs text-slate-500 group-hover:text-slate-300 transition-colors">
            {copied ? (
              <>
                <svg className="h-4 w-4 text-emerald-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
                <span className="text-emerald-400">Copied</span>
              </>
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" />
                </svg>
                Copy
              </>
            )}
          </span>
        </button>
        <p className="text-xs text-slate-600 mb-5">Click the words to copy them to your clipboard</p>
        <label className="flex items-center gap-2 justify-center mb-5 cursor-pointer">
          <input
            type="checkbox"
            checked={saved}
            onChange={e => setSaved(e.target.checked)}
            className="h-4 w-4 rounded border-slate-600 bg-dr-surface accent-blue-500"
          />
          <span className="text-sm text-slate-300">I have saved my recovery words</span>
        </label>
        <button
          onClick={onDone}
          disabled={!saved}
          className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Continue to new.vote
        </button>
      </div>
    </div>
  );
}

function RegisterForm() {
  const params     = useSearchParams();
  const router     = useRouter();
  const { refresh } = useAuth();

  // Invite context from landing page
  const inviteToken = params.get('invite') ?? undefined;
  const inviteForumName = params.get('forum') ?? undefined;

  // Plan selection — for invite flow: free (forum only) vs paid (all public)
  const [plan, setPlan] = useState<'free' | 'paid'>(inviteToken ? 'free' : 'free');

  const [userHandle,  setUserHandle]  = useState('');
  const [email,       setEmail]       = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio,         setBio]         = useState('');
  const [error,       setError]       = useState('');
  const [loading,     setLoading]     = useState(false);
  const [accessCode,  setAccessCode]  = useState<string | null>(null);
  const [agreed,      setAgreed]      = useState(false);
  const [consented,   setConsented]   = useState(false);
  const [ageBand,     setAgeBand]     = useState<AgeBand | typeof UNDER_16 | null>(null);
  // The age gate: once someone says they're under 16, this browser can't sign up for a day
  const [gated,       setGated]       = useState(false);
  useEffect(() => {
    try { const t = Number(localStorage.getItem('nv_age_gate')); if (t && Date.now() - t < 24 * 3600_000) setGated(true); } catch { /* storage blocked */ }
  }, []);
  function pickAge(b: AgeBand | typeof UNDER_16) {
    setAgeBand(b);
    if (b === UNDER_16) {
      setGated(true);
      try { localStorage.setItem('nv_age_gate', String(Date.now())); } catch { /* storage blocked */ }
      void fetch('/api/auth/passkey/register-options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ageBand: UNDER_16 }) }).catch(() => {});
    }
  }

  if (accessCode) {
    return (
      <AccessCodeScreen
        code={accessCode}
        onDone={() => refresh().then(() => { const n = params.get('next'); router.push(n && n.startsWith('/') && !n.startsWith('//') ? n : '/'); })}
      />
    );
  }

  async function register() {
    setError('');

    if (!userHandle.trim() || userHandle.trim().length < 3) {
      setError('Username must be at least 3 characters');
      return;
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(userHandle)) {
      setError('Username may only contain letters, numbers, _ and -');
      return;
    }
    if (bio.length > BIO_MAX) {
      setError(`Bio must be ${BIO_MAX} characters or fewer`);
      return;
    }
    if (!ageBand) {
      setError('Please tell us your age group');
      return;
    }
    if (!agreed) {
      setError('Please agree to the Terms to continue');
      return;
    }
    if (!consented) {
      setError('Please agree to how your posts and votes are kept, to continue');
      return;
    }
    if (!browserSupportsWebAuthn()) {
      setError('Your browser does not support passkeys. Please use a modern browser.');
      return;
    }

    setLoading(true);
    try {
      const optRes = await fetch('/api/auth/passkey/register-options', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          userHandle:  userHandle.trim(),
          email:       email.trim() || undefined,
          tier:        'debater',
          plan,
          displayName: displayName.trim() || undefined,
          bio:         bio.trim() || undefined,
          inviteToken,
          agreed,
          consented,
          ageBand,
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok) { setError(optData.error || 'Failed to start registration'); return; }

      let credential;
      try {
        credential = await startRegistration({ optionsJSON: optData });
      } catch (err) {
        if (err instanceof Error && err.name === 'NotAllowedError') {
          setError('Passkey registration was cancelled.');
        } else {
          setError('Passkey registration failed. Please try again.');
        }
        return;
      }

      const verRes = await fetch('/api/auth/passkey/register-verify', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(credential),
      });
      const verData = await verRes.json();
      if (!verRes.ok) { setError(verData.error || 'Verification failed'); return; }

      setAccessCode(verData.accessCode);
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-dr-base flex items-center justify-center px-4 py-16">
      <div className="card-dr w-full max-w-lg p-8">

        <FoundingOfferBanner compact />
        <div className="mb-4">
          <h1 className="text-xl font-bold text-slate-100 mb-1">
            {inviteToken ? 'Accept invitation' : 'Create your account'}
          </h1>
          {inviteToken && inviteForumName ? (
            <p className="text-sm text-slate-300">
              You&apos;ve been invited to join{' '}
              <span className="text-blue-300 font-medium">{inviteForumName}</span>.
              Choose your membership level below.
            </p>
          ) : (
            <p className="text-sm text-slate-400">Create a free debater account.</p>
          )}
        </div>

        <div className="space-y-4">

          {/* Plan selector — shown for invite flow */}
          {inviteToken && (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">Membership level</label>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setPlan('free')}
                  className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                    plan === 'free'
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-slate-700 hover:border-slate-600'
                  }`}
                >
                  <p className={`text-sm font-semibold ${plan === 'free' ? 'text-blue-300' : 'text-slate-300'}`}>
                    Join this forum — Free
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Full participation in this private forum. You also get your own private forum (invite up to 6 people).
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setPlan('paid')}
                  className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                    plan === 'paid'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-700 hover:border-slate-600'
                  }`}
                >
                  <p className={`text-sm font-semibold ${plan === 'paid' ? 'text-amber-300' : 'text-slate-300'}`}>
                    Join all public debates — Paid
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Everything in Free, plus access to the Public House and unlimited private forums.
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* Username */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Username <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={userHandle}
              onChange={e => setUserHandle(e.target.value)}
              placeholder="your_username"
              autoComplete="username"
              className="w-full rounded-lg border border-slate-700 bg-dr-surface px-3 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-1 text-xs text-slate-500">Letters, numbers, _ and - only. Shown publicly.</p>
          </div>

          {/* Display name */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Display name <span className="text-slate-500">(optional)</span>
            </label>
            <input
              type="text"
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              placeholder="e.g. Alice or The Pragmatist"
              autoComplete="name"
              className="w-full rounded-lg border border-slate-700 bg-dr-surface px-3 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Bio */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Short bio <span className="text-slate-500">(optional)</span>
            </label>
            <textarea
              value={bio}
              onChange={e => setBio(e.target.value)}
              placeholder="A sentence or two about your perspective or interests…"
              rows={3}
              maxLength={BIO_MAX + 10}
              className="w-full rounded-lg border border-slate-700 bg-dr-surface px-3 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
            />
            <p className={`mt-0.5 text-right text-xs ${bio.length > BIO_MAX ? 'text-red-400' : 'text-slate-500'}`}>
              {bio.length}/{BIO_MAX}
            </p>
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">
              Email <span className="text-slate-500">(optional)</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full rounded-lg border border-slate-700 bg-dr-surface px-3 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              You don&apos;t need one to join Societies and take part. It&apos;s needed for the newsletter, or if you start and run a Society
              of your own: the Society then needs a contact email so the new.vote team can reach you about reports or safety.
            </p>
          </div>

          {/* Passkey info */}
          <div className="rounded-lg border border-slate-700 bg-dr-surface px-4 py-3 flex items-start gap-3">
            <svg className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 0 1 21.75 8.25Z" />
            </svg>
            <p className="text-xs text-slate-400">
              We use <strong className="text-slate-300">passkeys</strong> — your device&apos;s biometrics (Face ID, fingerprint, Windows Hello).
              Easier and safer — no password to remember, and no passwords stored on the server. Four recovery words are shown once after signup.
            </p>
          </div>

          {/* Age group: only the band is kept, to keep younger members safe */}
          <div>
            <p className="block text-xs font-medium text-slate-400 mb-1">How old are you?</p>
            <div className="flex flex-wrap gap-2">
              {([UNDER_16, ...AGE_BANDS] as const).map(b => (
                <button key={b} type="button" onClick={() => pickAge(b)} disabled={gated}
                  className={`rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40 ${ageBand === b ? 'border-blue-500 bg-blue-500/15 text-blue-200' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}>
                  {b === UNDER_16 ? 'Under 16' : AGE_LABELS[b]}
                </button>
              ))}
            </div>
            {gated
              ? <p className="mt-2 rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-2 text-xs text-slate-300">Sorry, you can’t create an account on new.vote.</p>
              : <p className="mt-1 text-[11px] text-slate-500">We keep only your age group, to give younger members extra protection.
                  Under 18? <Link href="/young-people" target="_blank" className="text-blue-400 hover:text-blue-300">Read this first</Link>.</p>}
          </div>

          {/* Terms */}
          <label className="flex items-start gap-2.5 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={agreed}
              onChange={e => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 accent-blue-600"
            />
            <span>
              I agree to the{' '}
              <Link href="/terms" target="_blank" className="text-blue-400 hover:text-blue-300">Terms</Link>. I&apos;ve read the{' '}
              <Link href="/privacy" target="_blank" className="text-blue-400 hover:text-blue-300">Privacy Policy</Link>.
            </span>
          </label>

          {/* Explicit consent for special category data (UK GDPR Article 9): its own tick */}
          <label className="flex items-start gap-2.5 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={consented}
              onChange={e => setConsented(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 accent-blue-600"
            />
            <span>{SENSITIVE_CONSENT}</span>
          </label>

          {error && (
            <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            onClick={register}
            disabled={loading}
            className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? (
              'Creating account…'
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 0 1 21.75 8.25Z" />
                </svg>
                {inviteToken ? 'Accept & create account' : 'Create account with passkey'}
              </>
            )}
          </button>
        </div>

        <p className="mt-4 text-center text-xs text-slate-500">
          Already have an account?{' '}
          <Link href="/login" className="text-blue-400 hover:text-blue-300">Log in</Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
