'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { CONSENT_FREE_PATHS, SENSITIVE_CONSENT } from '@/lib/consent';

// Members who joined before sign-up asked for it: agree, once, to new.vote processing
// the political opinions and beliefs their posts and votes may show (UK GDPR
// Article 9). Until they do, it covers the page, except the pages explaining it and
// Your data (where they can download their data and delete their account instead).
export default function ConsentGate() {
  const { user } = useAuth();
  const path = usePathname() ?? '/';
  const [needed, setNeeded] = useState(false);
  const [tick, setTick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!user) { setNeeded(false); return; }
    fetch('/api/me/consent').then(r => r.ok ? r.json() : { needed: false }).then(d => setNeeded(!!d.needed)).catch(() => {});
  }, [user]);
  if (!needed || CONSENT_FREE_PATHS.some(p => path === p || path.startsWith(p + '/'))) return null;

  async function agree() {
    setBusy(true); setError('');
    const r = await fetch('/api/me/consent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agreed: true }) });
    setBusy(false);
    if (r.ok) setNeeded(false); else setError((await r.json().catch(() => ({}))).error ?? 'Couldn’t save that: try again');
  }
  const A = 'text-blue-400 hover:text-blue-300 underline underline-offset-2';
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4" role="dialog" aria-modal="true" aria-labelledby="consent-h">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-blue-700/50 bg-dr-card p-6 shadow-2xl">
        <h2 id="consent-h" className="text-lg font-semibold text-slate-100">One thing to agree to</h2>
        {!declined ? (
          <>
            <p className="text-sm leading-relaxed text-slate-300">
              On new.vote, what you post and how you vote can show your political opinions or beliefs. The law treats these as
              especially sensitive, so we need your clear agreement to keep and show them, even if you only use a username.
              New members agree when they sign up; you joined before we asked.
            </p>
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-700 bg-slate-900/40 p-3 text-sm text-slate-200">
              <input type="checkbox" checked={tick} onChange={e => setTick(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600" />
              <span>{SENSITIVE_CONSENT}</span>
            </label>
            <p className="text-xs text-slate-500">
              Read the <Link href="/privacy" className={A}>Privacy Policy</Link>. You can withdraw at any time by deleting your account on
              the <Link href="/my-data" className={A}>Your data</Link> page.
            </p>
            {error && <p className="text-sm text-rose-400">{error}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={agree} disabled={!tick || busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">{busy ? 'Saving…' : 'Agree and continue'}</button>
              <button onClick={() => setDeclined(true)} className="text-sm text-slate-400 hover:text-slate-200">I don’t agree</button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-slate-300">
              That’s your choice. Without it you can’t take part, because debating and voting are what new.vote is for.
              On the <Link href="/my-data" className={A}>Your data</Link> page you can download everything you’ve added, and delete your account.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/my-data" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">Go to Your data</Link>
              <button onClick={() => setDeclined(false)} className="text-sm text-slate-400 hover:text-slate-200">Back</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
