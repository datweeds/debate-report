'use client';

import MembersOnly from './MembersOnly';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import EmojiPicker from './EmojiPicker';
import RefButton, { insertAtCursor } from '@/components/refs/RefButton';
import SecureAccessDialog from '@/components/sealed/SecureAccessDialog';
import { useSecureAccess } from '@/components/sealed/useSecureAccess';
import { allThreadKeys, newSealedThread, openThreadText, type SealedMember } from '@/components/sealed/items';
import SwatchManager from '@/components/tasks/Managers';
import type { Swatch } from '@/components/tasks/shared';

type Thread = {
  id: string; title: string; created_at: string; last_post_at: string;
  pinned: boolean; locked: boolean; is_public?: boolean; author: string | null; post_count: number; last_author: string | null; new_count: number;
  category_id: string; muted?: boolean;
  protection: 'server' | 'sealed'; archived_at?: string | null; archived_by?: string | null; snippet?: string | null;
};

// What a sealed discussion gives up, said wherever someone chooses or opens one
export const SEALED_LIMITS = 'No AI features, no automatic abuse scanning, and no Sys Admin emergency access. Each member needs secure access (a recovery phrase); lost keys can’t be recovered by new.vote.';

const NewBadge = ({ n }: { n: number }) => n > 0
  ? <span className="flex-shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-300" title="New messages since you last opened it">{n > 99 ? '99+' : n} new</span>
  : null;

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// A Society's discussions: the list, and a form to start a new one.
export default function ThreadList({ societyId }: { societyId: number }) {
  const router = useRouter();
  const [data, setData] = useState<{ threads: Thread[]; categories: Swatch[]; archivedCount?: number; canPost: boolean; canModerate?: boolean; canMarkPublic?: boolean; allowSealed?: boolean; publicOnly?: { visibility: string; pending: boolean } | null } | null>(null);
  const access = useSecureAccess();
  const [sealedKeys, setSealedKeys] = useState<{ byThread: Map<string, Map<number, Uint8Array>>; members: SealedMember[] } | null>(null);
  const [sealIt, setSealIt] = useState(false);
  const [dialog, setDialog] = useState<'setup' | 'unlock' | null>(null);
  const [pinnedOpen, setPinnedOpen] = useState(false);   // pinned threads start collapsed
  // Categories start collapsed; the ones opened stay open for the rest of this visit (e.g. back from a discussion)
  const openKey = `discussions:open:${societyId}`;
  const [openCats, setOpenCats] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse((typeof window !== 'undefined' && sessionStorage.getItem(`discussions:open:${societyId}`)) || '[]')); } catch { return new Set(); }
  });
  function toggleCat(id: string) {
    setOpenCats(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      try { sessionStorage.setItem(openKey, JSON.stringify([...next])); } catch { /* private mode */ }
      return next;
    });
  }
  const [categoryId, setCategoryId] = useState('');
  const [managing, setManaging] = useState<{ counts: Record<string, { n: number; open: number }> } | null>(null);
  async function openCategoryManager() {
    const r = await fetch(`/api/societies/${societyId}/threads/categories`);
    const d = r.ok ? await r.json() : {};
    setManaging({ counts: d.counts ?? {} });
  }
  const [error, setError] = useState('');
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const [membersOnly, setMembersOnly] = useState<{ visibility: string; pending: boolean } | null>(null);
  // The Archive: finished discussions, read-only and searchable (?archive=1 keeps it on going back)
  const [archive, setArchive] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('archive') === '1');
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearched(query.trim()), 350); return () => clearTimeout(t); }, [query]);
  function showArchive(on: boolean) {
    setArchive(on); setQuery(''); setSearched('');
    const u = new URL(window.location.href);
    if (on) u.searchParams.set('archive', '1'); else u.searchParams.delete('archive');
    window.history.replaceState(null, '', u.toString());
  }
  const load = useCallback(async () => {
    const qs = archive ? `?archive=1${searched.length >= 2 ? `&q=${encodeURIComponent(searched)}` : ''}` : '';
    const r = await fetch(`/api/societies/${societyId}/threads${qs}`);
    const d = await r.json().catch(() => ({}));
    if (r.ok) setData(d);
    else if (d.membersOnly) setMembersOnly({ visibility: d.visibility, pending: d.pending });
    else setError('Could not load discussions.');
  }, [societyId, archive, searched]);
  useEffect(() => { load(); }, [load]);

  // Sealed threads' titles are opened here, in the browser, with this person's keys
  const hasSealed = !!data?.threads.some(t => t.protection === 'sealed');
  useEffect(() => {
    if (access.status !== 'ready' || !access.identity || (!hasSealed && !sealIt)) return;
    allThreadKeys(`/api/societies/${societyId}`, access.identity).then(setSealedKeys);
  }, [access.status, access.identity, hasSealed, sealIt, societyId]);
  const titleOf = (t: Thread): React.ReactNode => {
    if (t.protection !== 'sealed') return t.title;
    // Keys still loading: a quiet placeholder rather than a title that changes a moment later
    if (access.status === 'loading' || (access.status === 'ready' && !sealedKeys)) {
      return <span className="inline-block h-3.5 w-48 max-w-full animate-pulse rounded bg-slate-700/60 align-middle" aria-label="Loading title" />;
    }
    return openThreadText(sealedKeys?.byThread.get(t.id), t.id, t.title) ?? (access.status === 'ready' ? 'Sealed discussion (waiting for access)' : 'Sealed discussion');
  };

  // ?new=1&title=…&body=… opens the form prefilled (e.g. "Discuss" on a News story)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('new') !== '1') return;
    setComposing(true);
    setTitle((q.get('title') ?? '').slice(0, 200));
    setBody(q.get('body') ?? '');
  }, []);

  function insertEmoji(e: string) {
    const el = bodyRef.current;
    if (!el) { setBody(b => b + e); return; }
    const start = el.selectionStart ?? body.length;
    setBody(b => b.slice(0, start) + e + b.slice(el.selectionEnd ?? start));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + e.length, start + e.length); });
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError('');
    let payload: object = { title, body, categoryId };
    if (sealIt) {
      // Sealed here, in the browser, for every member with secure access
      if (access.status !== 'ready' || !access.identity) { setSaving(false); setDialog(access.status === 'locked' ? 'unlock' : 'setup'); return; }
      const members = sealedKeys?.members ?? (await allThreadKeys(`/api/societies/${societyId}`, access.identity)).members;
      payload = { ...newSealedThread(members, title.trim().slice(0, 200), body.trim()), categoryId };
    }
    const r = await fetch(`/api/societies/${societyId}/threads`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const d = await r.json();
    setSaving(false);
    if (!r.ok) { setError(d.error ?? 'Could not start the discussion'); return; }
    router.push(`/society/${societyId}/discussions/${d.id}`);
  }

  // Moderators pin a thread to the top of the board, or unpin it
  async function setPinned(t: Thread, pinned: boolean) {
    const r = await fetch(`/api/societies/${societyId}/threads/${t.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pinned }),
    });
    if (r.ok) { if (pinned) setPinnedOpen(true); load(); }
    else setError((await r.json().catch(() => ({}))).error ?? 'Could not change the pin');
  }

  // Society Admins make a discussion Public (anyone can read it, signed in or not), or private again
  async function setPublic(t: Thread, isPublic: boolean) {
    if (isPublic && !confirm('Make this discussion Public? Anyone will be able to read it, including people who aren’t signed in. Only members can reply.')) return;
    const r = await fetch(`/api/societies/${societyId}/threads/${t.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isPublic }),
    });
    if (r.ok) load();
    else setError((await r.json().catch(() => ({}))).error ?? 'Could not change who can read it');
  }

  // Sealed discussions' titles can only be searched here, once opened
  const searchHit = (t: Thread) => {
    if (!archive || searched.length < 2 || t.protection !== 'sealed') return true;
    const title = sealedKeys ? openThreadText(sealedKeys.byThread.get(t.id), t.id, t.title) : null;
    return !!title && title.toLowerCase().includes(searched.toLowerCase());
  };

  const row = (t: Thread) => (
    <li key={t.id} className="flex items-stretch">
      <Link href={`/society/${societyId}/discussions/${t.id}`} className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3.5 hover:bg-slate-800/40 transition-colors">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-slate-100">
            {t.pinned && <span className="mr-1.5 text-amber-400" title="Pinned">📌</span>}
            {t.locked && <span className="mr-1.5" title="Locked">🔒</span>}
            {t.protection === 'sealed' && <span className="mr-1.5" title="Sealed: end-to-end encrypted">🔐</span>}
            {titleOf(t)}
            {t.muted && <span className="ml-1.5 text-xs" title="You’ve turned off notifications for this discussion">🔕</span>}
            {t.is_public && !data?.publicOnly && <span className="ml-2 rounded-full border border-emerald-500/30 px-1.5 py-px text-[10px] font-semibold text-emerald-300" title="Anyone can read this, signed in or not">Public</span>}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Started by @{t.author ?? 'unknown'}
            {t.last_author && t.post_count > 1 ? ` · last reply by @${t.last_author}` : ''}
            {' · '}{t.archived_at
              ? `archived ${new Date(t.archived_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}${t.archived_by ? ` by @${t.archived_by}` : ''}`
              : timeAgo(t.last_post_at)}
          </p>
          {t.snippet && <p className="mt-1 line-clamp-2 text-xs italic text-slate-400">“{t.snippet}”</p>}
        </div>
        <NewBadge n={t.new_count} />
        <span className="flex-shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-400" title="Messages">
          {t.post_count}
        </span>
      </Link>
      {data?.canModerate && !archive && (
        <button onClick={() => setPinned(t, !t.pinned)} title={t.pinned ? 'Unpin from the top of the board' : 'Pin to the top of the board'}
          className="flex-shrink-0 px-3 text-xs text-slate-500 hover:bg-slate-800/40 hover:text-amber-300 transition-colors">
          {t.pinned ? 'Unpin' : 'Pin'}
        </button>
      )}
      {data?.canMarkPublic && t.protection !== 'sealed' && (
        <button onClick={() => setPublic(t, !t.is_public)} title={t.is_public ? 'Make it members-only again' : 'Let anyone read it, signed in or not'}
          className="flex-shrink-0 px-3 text-xs text-slate-500 hover:bg-slate-800/40 hover:text-emerald-300 transition-colors">
          {t.is_public ? 'Make private' : 'Make Public'}
        </button>
      )}
    </li>
  );

  if (membersOnly) return <MembersOnly societyId={societyId} visibility={membersOnly.visibility} pending={membersOnly.pending} />;
  if (!data) return error ? <p className="text-sm text-rose-400">{error}</p> : <div className="h-32 rounded-2xl bg-slate-800/40 animate-pulse" />;

  return (
    <div className="space-y-4">
      {managing && (
        <SwatchManager title="Discussion categories" url={`/api/societies/${societyId}/threads/categories`}
          intro="Every discussion is in one category, and members see each category as a group on the Discussions page. Changes save as you make them."
          items={data.categories} counts={managing.counts} min={1} noun="discussion" openLabel="not archived"
          deleteNote="They move to the first category in the list."
          onChanged={load} onClose={() => setManaging(null)} />
      )}
      {dialog && <SecureAccessDialog mode={dialog} onDone={() => setDialog(null)} onClose={() => setDialog(null)} />}
      {hasSealed && access.status !== 'ready' && access.status !== 'loading' && access.status !== 'signed-out' && (
        <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-slate-300">
          🔐 Some discussions here are sealed.{' '}
          <button onClick={() => setDialog(access.status === 'locked' ? 'unlock' : 'setup')} className="font-semibold text-blue-300 hover:underline">
            {access.status === 'locked' ? 'Unlock secure access' : 'Set up secure access'}
          </button>{' '}to read them.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex overflow-hidden rounded-lg border border-slate-700 text-xs">
            <button onClick={() => showArchive(false)} className={`px-3 py-1.5 ${!archive ? 'bg-slate-700 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>Discussions</button>
            <button onClick={() => showArchive(true)} className={`px-3 py-1.5 ${archive ? 'bg-slate-700 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}
              title="Finished discussions: read-only, and searchable">🗄️ Archive{data.archivedCount ? ` (${data.archivedCount})` : ''}</button>
          </div>
          {!archive && <p className="hidden text-sm text-slate-400 sm:block">Talk about anything to do with this Society.</p>}
        </div>
        <div className="flex items-center gap-2">
          {data.canModerate && !archive && (
            <button onClick={openCategoryManager} title="Add, rename, recolour, reorder or delete this Society’s discussion categories"
              className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-slate-500">Categories</button>
          )}
          {data.canPost && !composing && !archive && (
            <button onClick={() => setComposing(true)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">
              + Start a discussion
            </button>
          )}
        </div>
      </div>

      {archive && (
        <div className="space-y-1.5">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search archived discussions: titles and messages"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none" />
          <p className="text-[11px] text-slate-500">Finished discussions, kept to read. They’re read-only; whoever started one, or a Society Admin, can restore it.</p>
        </div>
      )}

      {composing && !archive && (
        <form onSubmit={create} className="rounded-2xl border border-slate-800 bg-dr-card p-4 space-y-3">
          <input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} required autoFocus
            placeholder="Title"
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none" />
          {data.categories.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Category
              <select value={categoryId || data.categories[0].id} onChange={e => setCategoryId(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm text-slate-100 focus:border-blue-500 focus:outline-none">
                {data.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <textarea ref={bodyRef} value={body} onChange={e => setBody(e.target.value)} rows={5} maxLength={5000} required
            placeholder="What would you like to discuss? Links are fine."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none" />
          {data.allowSealed && (
            <label className="flex items-start gap-2.5 rounded-lg border border-slate-800 p-2.5 text-xs">
              <input type="checkbox" checked={sealIt} onChange={e => setSealIt(e.target.checked)} className="mt-0.5 accent-emerald-500" />
              <span className="text-slate-300">
                <span className="font-semibold text-slate-100">🔐 Seal this discussion</span>: end-to-end encrypted in members’ browsers, so only members can read it, not new.vote.
                {sealIt && (
                  <span className="mt-1 block text-amber-200/90">
                    {SEALED_LIMITS}
                    {access.status === 'none' && <> <button type="button" onClick={() => setDialog('setup')} className="font-semibold text-blue-300 hover:underline">Set up secure access</button> first.</>}
                    {access.status === 'locked' && <> <button type="button" onClick={() => setDialog('unlock')} className="font-semibold text-blue-300 hover:underline">Unlock secure access</button> on this device first.</>}
                    {access.status === 'ready' && sealedKeys && (() => {
                      const without = sealedKeys.members.filter(m => !m.public_key).length;
                      return without ? <> {without} member{without === 1 ? ' hasn’t' : 's haven’t'} set up secure access yet: they can read it once they do and another member opens it.</> : null;
                    })()}
                  </span>
                )}
              </span>
            </label>
          )}
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <div className="flex items-center gap-2">
            <EmojiPicker onPick={insertEmoji} />
            <RefButton society={societyId} onPick={p => insertAtCursor(bodyRef.current, body, setBody, p.url)} />
            <span className="flex-1" />
            <button type="button" onClick={() => setComposing(false)} className="text-sm text-slate-500 hover:text-slate-300 px-2">Cancel</button>
            <button type="submit" disabled={saving || !title.trim() || !body.trim()}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
              {saving ? 'Posting…' : 'Post'}
            </button>
          </div>
        </form>
      )}

      {data.publicOnly ? (
        <MembersOnly societyId={societyId} visibility={data.publicOnly.visibility} pending={data.publicOnly.pending} someVisible />
      ) : !data.canPost && (
        <p className="text-xs text-slate-500">Log in and join this Society to take part.</p>
      )}

      {archive ? (() => {
        const list = data.threads.filter(searchHit);
        return list.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-dr-card p-10 text-center text-sm text-slate-500">
            {searched.length >= 2 ? `Nothing in the Archive matches “${searched}”.` : 'Nothing archived yet. Open a finished discussion and choose Archive.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-800/60 rounded-2xl border border-slate-800 bg-dr-card overflow-hidden">{list.map(row)}</ul>
        );
      })() : data.threads.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-dr-card p-10 text-center text-sm text-slate-500">
          No discussions yet.{data.canPost ? ' Start the first one.' : ''}
        </div>
      ) : (() => {
        const pinned = data.threads.filter(t => t.pinned), rest = data.threads.filter(t => !t.pinned);
        const pinnedNew = pinned.reduce((n, t) => n + t.new_count, 0);
        return (
          <>
            {pinned.length > 0 && (
              <section className="rounded-2xl border border-amber-500/25 bg-dr-card overflow-hidden">
                <button onClick={() => setPinnedOpen(o => !o)} aria-expanded={pinnedOpen}
                  className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-100 hover:bg-slate-800/40 transition-colors">
                  <span className={`text-xs text-slate-500 transition-transform ${pinnedOpen ? 'rotate-90' : ''}`}>▶</span>
                  <span className="text-amber-400">📌</span>
                  <span className="flex-1">Pinned ({pinned.length})</span>
                  <NewBadge n={pinnedNew} />
                </button>
                {pinnedOpen && <ul className="divide-y divide-slate-800/60 border-t border-slate-800/60">{pinned.map(row)}</ul>}
              </section>
            )}
            {data.categories.length <= 1 ? rest.length > 0 && (
              // Only the one category: no need to group
              <ul className="divide-y divide-slate-800/60 rounded-2xl border border-slate-800 bg-dr-card overflow-hidden">
                {rest.map(row)}
              </ul>
            ) : data.categories.map(c => {
              const list = rest.filter(t => t.category_id === c.id);
              if (data.publicOnly && !list.length) return null;
              const unread = list.reduce((n, t) => n + t.new_count, 0);
              const open = openCats.has(c.id);
              return (
                <section key={c.id} className="rounded-2xl border border-slate-800 bg-dr-card overflow-hidden">
                  <button onClick={() => toggleCat(c.id)} aria-expanded={open}
                    className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-100 hover:bg-slate-800/40 transition-colors">
                    <span className={`text-xs text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
                    <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
                    <span className="flex-1">
                      {c.name}{' '}
                      <span className={unread ? 'text-emerald-300' : 'font-normal text-slate-500'} title="New messages since you last looked">({unread > 999 ? '999+' : unread})</span>
                    </span>
                    <span className="text-xs font-normal text-slate-500">{list.length} discussion{list.length === 1 ? '' : 's'}</span>
                  </button>
                  {open && (list.length
                    ? <ul className="divide-y divide-slate-800/60 border-t border-slate-800/60">{list.map(row)}</ul>
                    : <p className="border-t border-slate-800/60 px-4 py-3 text-xs text-slate-500">No discussions in this category yet.</p>)}
                </section>
              );
            })}
          </>
        );
      })()}
    </div>
  );
}
