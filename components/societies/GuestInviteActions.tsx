'use client';

import { useState } from 'react';
import Link from 'next/link';

// On a personal invitation's page: look around as a guest, or join if signed in.
export default function GuestInviteActions({ token, signedIn }: { token: string; signedIn: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function go(path: string) {
    setBusy(true); setError('');
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (d.ageCheck) { window.location.href = '/age-check'; return; }
    if (!r.ok) { setError(d.error ?? 'Something went wrong'); return; }
    window.location.href = d.href;
  }
  return (
    <div className="space-y-3">
      {signedIn ? (
        <button onClick={() => go('/api/guest/accept')} disabled={busy} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
          {busy ? 'Joining…' : 'Join the Society'}
        </button>
      ) : (
        <>
          <button onClick={() => go('/api/guest/claim')} disabled={busy} className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
            {busy ? 'Opening…' : 'Look around'}
          </button>
          <p className="text-xs text-slate-500">No account needed to look. When you want to take part, create a username: it takes a minute.
            Already on new.vote? <Link href="/login" className="text-blue-400 hover:underline">Log in</Link>, then open this link again.</p>
        </>
      )}
      {error && <p className="text-sm text-rose-400">{error}</p>}
    </div>
  );
}
