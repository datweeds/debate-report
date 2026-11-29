'use client';

import Link from 'next/link';

// Shown to visitors who aren't signed in, above the items a Society Admin has made
// Public (Documents, Events, Polls, Debates): everything else needs an account.
export default function PublicOnlyNote({ what }: { what: string }) {
  const next = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-500/25 bg-blue-500/5 px-4 py-3 text-sm text-slate-300">
      <span>You’re seeing the {what} this Society has made Public. Log in to see them all.</span>
      <span className="flex gap-2">
        <Link href={`/login?next=${encodeURIComponent(next)}`} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500">Log in</Link>
        <Link href={`/register?next=${encodeURIComponent(next)}`} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800">Sign up</Link>
      </span>
    </div>
  );
}

/** A small "Public" tag on an item anyone can see, signed in or not. */
export function PublicBadge() {
  return (
    <span className="ml-2 inline-block rounded-full border border-emerald-500/30 px-1.5 py-px align-middle text-[10px] font-semibold text-emerald-300"
      title="Anyone can see this, signed in or not">Public</span>
  );
}
