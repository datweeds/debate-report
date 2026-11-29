'use client';

import { useCallback, useEffect, useState } from 'react';

type Invite = { id: string; recipient: string; created_at: string; expires_at: string; revoked_at: string | null; claimed_at: string | null;
  views: number; last_seen_at: string | null; joined_at: string | null; joined_handle: string | null; created_by_handle: string | null };
const fmt = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** Copy the invitation (or just the link), or open it in the sender's own email. */
export function ShareInvitation({ link, text, subject, note }: { link: string; text: string; subject: string; note: string }) {
  const [copied, setCopied] = useState('');
  const copy = async (v: string, what: string) => { try { await navigator.clipboard.writeText(v); setCopied(what); } catch { setCopied(''); } };
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
      <p className="text-xs text-emerald-300">{note}</p>
      <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded bg-slate-900 p-2 text-xs text-slate-200">{text}</pre>
      <div className="flex flex-wrap gap-2 text-xs">
        <button onClick={() => copy(text, 'invitation')} className="rounded-lg bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-500">{copied === 'invitation' ? 'Copied' : 'Copy invitation'}</button>
        <button onClick={() => copy(link, 'link')} className="rounded-lg border border-slate-600 px-3 py-1 text-slate-200 hover:border-slate-400">{copied === 'link' ? 'Copied' : 'Copy link only'}</button>
        <a href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`} className="rounded-lg border border-slate-600 px-3 py-1 text-slate-200 hover:border-slate-400">Email it</a>
      </div>
    </div>
  );
}

// Manage society: the Society's own words for its invitations, and personal invitations.
export default function InvitationsCard({ societyId, initialMessage }: { societyId: number; initialMessage: string }) {
  const [message, setMessage] = useState(initialMessage);
  const [savedMsg, setSavedMsg] = useState('');
  const [list, setList] = useState<Invite[] | null>(null);
  const [recipient, setRecipient] = useState('');
  const [made, setMade] = useState<{ link: string; text: string; subject: string } | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => fetch(`/api/manage/societies/${societyId}/guest-invites`).then(r => r.ok ? r.json() : { invites: [] }).then(d => setList(d.invites)).catch(() => setList([])), [societyId]);
  useEffect(() => { void load(); }, [load]);
  async function saveMessage() {
    setSavedMsg('');
    const r = await fetch(`/api/manage/societies/${societyId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invite_message: message }) });
    setSavedMsg(r.ok ? 'Saved' : 'Couldn’t save');
  }
  async function create(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMade(null);
    const r = await fetch(`/api/manage/societies/${societyId}/guest-invites`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipient }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(d.error ?? 'Couldn’t create it'); return; }
    setMade(d); setRecipient(''); void load();
  }
  async function revoke(id: string) {
    if (!confirm('Withdraw this invitation? If they are looking around as a guest, that stops at once.')) return;
    await fetch(`/api/manage/societies/${societyId}/guest-invites`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inviteId: id }) });
    void load();
  }
  const field = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600';
  return (
    <div className="space-y-5 rounded-2xl border border-slate-800 bg-dr-card p-5">
      <div>
        <h3 className="text-sm font-semibold text-slate-100">Invitations</h3>
        <p className="mt-1 text-xs text-slate-400">Your Society&apos;s own words, added to every invitation you copy or email (personal invitations and invite links).</p>
        <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} maxLength={1000} className={`${field} mt-2`}
          placeholder="e.g. We meet online every other Tuesday to debate local issues. We'd love you to join us." />
        <div className="mt-1 flex items-center gap-3"><button onClick={saveMessage} className="text-xs text-blue-400 hover:text-blue-300">Save message</button>{savedMsg && <span className={`text-xs ${savedMsg === 'Saved' ? 'text-emerald-300' : 'text-rose-300'}`}>{savedMsg === 'Saved' ? '✓ Saved' : savedMsg}</span>}</div>
      </div>

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Personal invitations</h4>
        <p className="mt-1 text-xs text-slate-400">
          For one person: they can look around the Society for 14 days, read-only and without an account, and join by creating a username.
          The link works on the first device it&apos;s opened on, so it can&apos;t be passed on.
        </p>
        <form onSubmit={create} className="mt-2 flex flex-wrap gap-2">
          <input value={recipient} onChange={e => setRecipient(e.target.value)} maxLength={120} placeholder="Who is it for? (their name)" className={`${field} min-w-[12rem] flex-1`} />
          <button type="submit" disabled={recipient.trim().length < 2} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">Create invitation</button>
        </form>
        {err && <p className="mt-1 text-xs text-rose-400">{err}</p>}
        {made && <ShareInvitation {...made} note="Copy or email it now: the link can’t be shown again." />}
        {list && list.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-800/60 text-xs">
            {list.map(i => {
              const expired = new Date(i.expires_at) < new Date();
              const state = i.joined_at ? `Joined as @${i.joined_handle ?? 'a member'} on ${fmt(i.joined_at)}`
                : i.revoked_at ? 'Withdrawn' : expired ? 'Expired'
                : i.claimed_at ? `Opened ${fmt(i.claimed_at)} · ${i.views} visit${i.views === 1 ? '' : 's'}${i.last_seen_at ? `, last ${fmt(i.last_seen_at)}` : ''}` : 'Not opened yet';
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="font-medium text-slate-200">{i.recipient}</span>
                  <span className={i.joined_at ? 'text-emerald-300' : i.revoked_at || expired ? 'text-slate-500' : 'text-amber-200'}>{state}</span>
                  <span className="text-slate-500">sent {fmt(i.created_at)}{i.created_by_handle ? ` by @${i.created_by_handle}` : ''}{!i.joined_at && !i.revoked_at && !expired ? ` · until ${fmt(i.expires_at)}` : ''}</span>
                  {!i.joined_at && !i.revoked_at && !expired && <button onClick={() => revoke(i.id)} className="ml-auto text-rose-400 hover:text-rose-300">Withdraw</button>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
