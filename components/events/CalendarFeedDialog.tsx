'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

// "Subscribe in your calendar app": a member's secret calendar link (iCal feed) for Proton, Apple,
// Google or Outlook. The Society's admins must allow these, and the member agrees to keep it private.

type Info = { allowed: boolean; sealed: boolean; canModerate: boolean; link: { createdAt: string; lastUsedAt: string | null } | null };

const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export default function CalendarFeedDialog({ societyId, societyName, onClose }: { societyId: number; societyName?: string; onClose: () => void }) {
  const api = `/api/societies/${societyId}/events/feed`;
  const [info, setInfo] = useState<Info | null>(null);
  const [agree, setAgree] = useState(false);
  const [url, setUrl] = useState('');            // a link just made: shown this once
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [making, setMaking] = useState(false);   // replacing an existing link

  useEffect(() => {
    fetch(api).then(r => (r.ok ? r.json() : Promise.reject())).then(setInfo).catch(() => setError('Couldn’t load your calendar link.'));
  }, [api]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !url) onClose(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose, url]);

  async function create() {
    setBusy(true); setError('');
    const r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agree }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error ?? 'Couldn’t make the link'); return; }
    setUrl(d.url); setAgree(false); setMaking(false);
    setInfo(i => i && { ...i, link: { createdAt: new Date().toISOString(), lastUsedAt: null } });
  }
  async function turnOff() {
    if (!confirm('Turn off your calendar link? Calendar apps using it will stop getting this Society’s events. You can make a new link later.')) return;
    setBusy(true);
    const r = await fetch(api, { method: 'DELETE' });
    setBusy(false);
    if (r.ok) { setUrl(''); setInfo(i => i && { ...i, link: null }); } else setError('Couldn’t turn the link off');
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* select it by hand */ }
  }

  const btn = 'rounded-lg px-3 py-1.5 text-sm font-semibold disabled:opacity-50';
  const showForm = info?.allowed && !info.sealed && !url && (!info.link || making);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="feed-title"
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-slate-700 bg-dr-card p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl">
        <h3 id="feed-title" className="text-lg font-semibold text-slate-100">Subscribe in your calendar app</h3>
        <p className="mt-1 text-sm text-slate-400">
          A private link that puts {societyName ? <>{societyName}’s</> : 'this Society’s'} events into Proton Calendar, Apple Calendar, Google Calendar or Outlook,
          and keeps them up to date. It covers the past month and the next year.
        </p>

        {!info && !error && <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-800/40" />}
        {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}

        {info && !info.allowed && (
          <div className="mt-4 rounded-xl border border-slate-700 p-3 text-sm text-slate-300">
            {info.canModerate ? (
              <>Calendar links are off for this Society. As a Society Admin you can allow them in{' '}
                <Link href={`/dashboard/societies?society=${societyId}`} className="text-blue-400 hover:underline">Manage Society → Privacy</Link>.</>
            ) : 'This Society’s admins haven’t turned on calendar links. You can still add single events with “Add to my calendar”.'}
          </div>
        )}

        {info?.allowed && info.sealed && (
          <p className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-sm text-slate-300">
            This calendar is sealed: only members’ browsers can read its events, so a calendar app can’t. Use “Add to my calendar” on single events instead.
          </p>
        )}

        {/* An existing link */}
        {info?.allowed && !info.sealed && info.link && !url && !making && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-slate-300">
              You have a calendar link, made on {when(info.link.createdAt)}.{' '}
              {info.link.lastUsedAt ? <>A calendar app last fetched it on {when(info.link.lastUsedAt)}.</> : 'No calendar app has used it yet.'}
            </p>
            <p className="text-xs text-slate-500">For your safety the link is only shown when it’s made. To add it to another app, make a new link: the old one stops working.</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => setMaking(true)} disabled={busy} className={`${btn} border border-slate-600 text-slate-200 hover:border-slate-400`}>Make a new link</button>
              <button onClick={turnOff} disabled={busy} className={`${btn} text-rose-300 hover:text-rose-200`}>Turn off my link</button>
            </div>
          </div>
        )}

        {/* Agreeing to keep it private, then making it */}
        {showForm && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-slate-300">
              <p className="font-semibold text-amber-200">Keep this link private</p>
              <p className="mt-1">The link works like a password, but it can’t be protected the way your account is:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-400">
                <li><span className="text-slate-300">Anyone who has it can read every event</span> in this Society’s calendar (titles, places, details and meeting links) without signing in or being a member.</li>
                <li>It doesn’t need your passkey, so if it leaks, nothing else stands in the way.</li>
                <li>Calendar apps keep it on their own servers, so treat any app you add it to as having a copy.</li>
                <li>Members trust that the Society’s events stay among members. A leaked link could reveal where and when people meet.</li>
              </ul>
              <p className="mt-2 text-slate-400">
                So don’t paste it into chats, emails, documents or shared calendars, and don’t include it in screenshots. If you think someone else may have it,
                come back here and make a new link or turn it off: the old one stops working straight away.
              </p>
            </div>
            <label className="flex items-start gap-2 text-sm text-slate-200">
              <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-1 accent-amber-500" />
              <span>I’ll keep this link private, use it only in my own calendar app, and replace it if it may have been shared.</span>
            </label>
            {info?.link && <p className="text-xs text-slate-500">Making a new link stops your old one working: update your calendar app with the new one.</p>}
            <div className="flex flex-wrap gap-2">
              <button onClick={create} disabled={!agree || busy} className={`${btn} bg-blue-600 text-white hover:bg-blue-500`}>{busy ? 'Making…' : 'Make my link'}</button>
              {making && <button onClick={() => setMaking(false)} className="px-2 text-sm text-slate-500 hover:text-slate-300">Cancel</button>}
            </div>
          </div>
        )}

        {/* The new link: shown once */}
        {url && (
          <div className="mt-4 space-y-3">
            <p className="text-sm font-semibold text-emerald-300">Your link is ready. Copy it now: it won’t be shown again.</p>
            <div className="flex gap-2">
              <input readOnly value={url} onFocus={e => e.target.select()} aria-label="Your private calendar link"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-200" />
              <button onClick={copy} className={`${btn} bg-blue-600 text-white hover:bg-blue-500`}>{copied ? 'Copied' : 'Copy'}</button>
            </div>
            <div className="rounded-xl border border-slate-700 p-3 text-xs text-slate-400">
              <p className="font-semibold text-slate-300">Adding it to your calendar</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li><span className="text-slate-300">Proton Calendar</span> (web): in the left-hand list, next to “Other calendars”, choose <span className="text-slate-300">+</span> → <span className="text-slate-300">Add calendar from URL</span>, and paste the link.</li>
                <li><span className="text-slate-300">Apple Calendar</span>: File → New Calendar Subscription (Mac), or Settings → Calendar → Accounts → Add Subscribed Calendar (iPhone).</li>
                <li><span className="text-slate-300">Google Calendar</span> (web): Other calendars → + → From URL.</li>
                <li><span className="text-slate-300">Outlook</span>: Add calendar → Subscribe from web.</li>
              </ul>
              <p className="mt-2">Apps check for changes every few hours, so new or changed events can take a while to appear.</p>
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-1.5 text-sm text-slate-200 hover:border-slate-400">{url ? 'Done' : 'Close'}</button>
        </div>
      </div>
    </div>
  );
}
