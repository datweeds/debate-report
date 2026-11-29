'use client';

import { useState } from 'react';

const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';

// Ask the Society's Admins a question. Signed in with an account email: just the question
// (replies go to that email). Otherwise: name, email and the question, with an optional
// (unticked) newsletter sign-up.
export default function SocietyContactForm({ societyId, loggedIn, accountEmail }: {
  societyId: number;
  loggedIn: boolean;
  accountEmail?: string | null;
}) {
  const needEmail = !accountEmail;
  const [f, setF] = useState({ name: '', email: '', message: '', website: '', newsletter: false });
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState('sending'); setError('');
    const r = await fetch(`/api/societies/${societyId}/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
    if (r.ok) { setState('sent'); return; }
    setState('idle'); setError((await r.json().catch(() => ({}))).error ?? 'Could not send');
  }
  if (state === 'sent') {
    return (
      <p className="mt-3 text-sm text-emerald-300">
        Sent. The Society Admins will reply by email{accountEmail ? ` to ${accountEmail}` : ''}.
        {f.newsletter && ' You’re also signed up to the new.vote newsletter (every issue has an unsubscribe link).'}
      </p>
    );
  }
  return (
    <form onSubmit={send} className="mt-3 space-y-2">
      {!loggedIn && (
        <input value={f.name} onChange={e => setF(v => ({ ...v, name: e.target.value }))} required maxLength={100} placeholder="Your name" className={inputCls} />
      )}
      {needEmail && (
        <input value={f.email} onChange={e => setF(v => ({ ...v, email: e.target.value }))} required type="email" maxLength={200} placeholder="Your email (for their reply)" className={inputCls} />
      )}
      <textarea value={f.message} onChange={e => setF(v => ({ ...v, message: e.target.value }))} required rows={4} maxLength={5000} placeholder="Your question or message" className={inputCls} />
      {/* Honeypot: hidden from people, filled by bots */}
      <input value={f.website} onChange={e => setF(v => ({ ...v, website: e.target.value }))} tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {needEmail && (
        <label className="flex items-start gap-2 text-xs text-slate-400">
          <input type="checkbox" checked={f.newsletter} onChange={e => setF(v => ({ ...v, newsletter: e.target.checked }))} className="mt-0.5" />
          <span>Also send me the new.vote newsletter (occasional; unsubscribe any time).</span>
        </label>
      )}
      {error && <p className="text-xs text-rose-400">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === 'sending'} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
          {state === 'sending' ? 'Sending…' : 'Send'}
        </button>
        <span className="text-[11px] text-slate-500">
          {accountEmail ? `Replies go to your account email, ${accountEmail}.` : 'Your email is passed to the Society Admins so they can reply; it isn’t shown publicly.'}
        </span>
      </div>
    </form>
  );
}
