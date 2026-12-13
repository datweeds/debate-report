'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Email from '@/components/Email';

// Reached from "Unsubscribe or delete my details" in every newsletter. Nothing happens until the
// person chooses, so a link checker opening the page can't unsubscribe anyone by accident.

type Info = { email: string; active: boolean; account: boolean };
type Done = 'unsubscribed' | 'resubscribed' | 'deleted' | 'account' | null;

const btn = 'rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50';

function Preferences() {
  const params = useSearchParams();
  const token = params.get('token');
  // From a test copy sent to someone who isn't a subscriber: show what subscribers see, with nothing to act on
  const sample = !token && params.get('sample') === '1';
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState(token || sample ? '' : 'This link isn’t complete. Please use the link from the newsletter email.');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done>(null);
  const [confirmForget, setConfirmForget] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/blog/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(async r => { const d = await r.json().catch(() => ({})); if (r.ok) setInfo(d); else setError(d.error ?? 'This link isn’t valid.'); })
      .catch(() => setError('Couldn’t load your details. Please try again.'));
  }, [token]);

  const act = useCallback(async (action: 'unsubscribe' | 'resubscribe' | 'forget') => {
    setBusy(true); setError('');
    const r = await fetch('/api/blog/unsubscribe', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, action }),
    }).catch(() => null);
    setBusy(false);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setError(d.error ?? 'Something went wrong. Please try again.'); return; }
    if (action === 'forget') { setDone(d.account ? 'account' : 'deleted'); setInfo(i => i && { ...i, active: false }); return; }
    setInfo(i => i && { ...i, active: d.active });
    setDone(action === 'unsubscribe' ? 'unsubscribed' : 'resubscribed');
  }, [token]);

  if (sample) {
    return (
      <div className="space-y-6">
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <strong>This is a sample.</strong> You opened it from a test copy, and your address isn’t on the subscriber list, so there’s
          nothing to change. Each subscriber’s own button opens this page for their address.
        </p>
        <div className="text-center">
          <h1 className="mb-2 text-2xl font-bold text-slate-100">Newsletter and your details</h1>
          <p className="text-sm text-slate-400">For s•••@example.com</p>
        </div>
        <section className="rounded-2xl border border-slate-700 bg-dr-card p-5">
          <h2 className="text-base font-semibold text-slate-100">The newsletter</h2>
          <p className="mt-2 text-sm text-slate-400">You’re subscribed to the new.vote newsletter.</p>
          <button disabled className={`mt-3 ${btn} bg-blue-600 text-white`}>Unsubscribe from the newsletter</button>
        </section>
        <section className="rounded-2xl border border-rose-500/30 bg-dr-card p-5">
          <h2 className="text-base font-semibold text-rose-200">Delete my details from new.vote</h2>
          <p className="mt-2 text-sm text-slate-400">This removes your email address from new.vote entirely. You won’t receive anything from us again.</p>
          <button disabled className={`mt-3 ${btn} border border-rose-500/50 text-rose-300`}>Delete my details…</button>
        </section>
      </div>
    );
  }

  if (error && !info) {
    return (
      <div className="text-center">
        <h1 className="mb-3 text-2xl font-bold text-slate-100">Link not recognised</h1>
        <p className="mb-6 text-sm text-slate-400">
          {error} If you’re still receiving emails,{' '}
          <Email user="hello" className="text-blue-400 underline underline-offset-2 hover:text-blue-300">contact us</Email>{' '}
          and we’ll remove you.
        </p>
        <Link href="/" className="text-sm text-blue-400 hover:text-blue-300">Go to the home page →</Link>
      </div>
    );
  }
  if (!info) return <p className="text-center text-sm text-slate-400">Loading…</p>;

  if (done === 'deleted') {
    return (
      <div className="text-center">
        <h1 className="mb-3 text-2xl font-bold text-slate-100">Your details have been deleted</h1>
        <p className="mb-6 text-sm text-slate-400">We’ve removed {info.email} and won’t email you again. Thank you for reading.</p>
        <Link href="/" className="text-sm text-blue-400 hover:text-blue-300">Go to the home page →</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h1 className="mb-2 text-2xl font-bold text-slate-100">Newsletter and your details</h1>
        <p className="text-sm text-slate-400">For {info.email}</p>
      </div>

      {/* Just the newsletter */}
      <section className="rounded-2xl border border-slate-700 bg-dr-card p-5">
        <h2 className="text-base font-semibold text-slate-100">The newsletter</h2>
        {done === 'unsubscribed' && <p className="mt-2 text-sm text-emerald-300">You’ve been unsubscribed. You won’t receive any more newsletters.</p>}
        {done === 'resubscribed' && <p className="mt-2 text-sm text-emerald-300">Welcome back: you’re subscribed again.</p>}
        <p className="mt-2 text-sm text-slate-400">
          {info.active ? 'You’re subscribed to the new.vote newsletter.' : 'You’re not subscribed to the newsletter.'}
        </p>
        <button onClick={() => act(info.active ? 'unsubscribe' : 'resubscribe')} disabled={busy}
          className={`mt-3 ${btn} ${info.active ? 'bg-blue-600 text-white hover:bg-blue-500' : 'border border-slate-600 text-slate-200 hover:border-slate-400'}`}>
          {info.active ? 'Unsubscribe from the newsletter' : 'Subscribe again'}
        </button>
      </section>

      {/* Everything */}
      <section className="rounded-2xl border border-rose-500/30 bg-dr-card p-5">
        <h2 className="text-base font-semibold text-rose-200">Delete my details from new.vote</h2>
        {done === 'account' ? (
          <div className="mt-2 space-y-2 text-sm text-slate-300">
            <p>You’ve been unsubscribed from the newsletter.</p>
            <p>
              This email address belongs to a <strong>new.vote account</strong>. To delete the account, sign in and go to{' '}
              <Link href="/my-data" className="text-blue-300 underline underline-offset-2 hover:text-blue-200">My data</Link>.
              We ask you to sign in so that no one else can delete your account from a forwarded email.
            </p>
            <p className="text-slate-400">
              If you’re the only Society Admin of any Society, you can delete those Societies at the same time. Their members will be told, and
              everything in them (debates, discussions, documents, events, polls, projects and tasks) is held for 30 days before it’s erased,
              so you can still ask us to reinstate one.
            </p>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-slate-400">
              {info.account
                ? 'This removes you from the newsletter. Your email address also belongs to a new.vote account: after this, we’ll show you how to delete the account itself.'
                : 'This removes your email address from new.vote entirely. You won’t receive anything from us again.'}
            </p>
            {!confirmForget ? (
              <button onClick={() => setConfirmForget(true)} disabled={busy}
                className={`mt-3 ${btn} border border-rose-500/50 text-rose-300 hover:bg-rose-500/10`}>Delete my details…</button>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button onClick={() => act('forget')} disabled={busy} className={`${btn} bg-rose-600 text-white hover:bg-rose-500`}>
                  {busy ? 'Deleting…' : 'Yes, delete my details'}
                </button>
                <button onClick={() => setConfirmForget(false)} disabled={busy} className="px-2 text-sm text-slate-400 hover:text-slate-200">Cancel</button>
              </div>
            )}
          </>
        )}
      </section>

      {error && <p className="text-center text-sm text-rose-400">{error}</p>}
      <p className="text-center text-xs text-slate-500">
        Questions? <Link href="/contact" className="underline underline-offset-2 hover:text-slate-300">Contact us</Link> · <Link href="/privacy" className="underline underline-offset-2 hover:text-slate-300">Privacy policy</Link>
      </p>
    </div>
  );
}

export default function UnsubscribePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-dr-base px-4">
      <div className="w-full max-w-lg py-16">
        <Suspense fallback={<p className="text-center text-sm text-slate-400">Loading…</p>}>
          <Preferences />
        </Suspense>
      </div>
    </div>
  );
}
