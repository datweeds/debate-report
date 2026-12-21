'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import CloseButton from '@/components/ui/CloseButton';

type Inbox = 'library' | 'admins';
const TEAM: Record<Inbox, string> = { library: 'Library', admins: 'Society Admins' };
type Thread = {
  id: string; inbox: Inbox; subject: string; started_by: string; archived: boolean; unread: boolean; last_at: string;
  with: { id: string | null; handle: string | null; name: string | null; guest: boolean; email?: string | null };
  title: { id: string; title: string } | null; hold_id: string | null; last: { from_staff: boolean; text: string }; count: number;
};
type Msg = { id: string; from_staff: boolean; body: string; created_at: string; author: { id: string; handle: string; name: string | null } | null; channels?: string[]; mine: boolean };
type Detail = { thread: Thread; asStaff: boolean; reach: { email: string | null; push: boolean } | null; messages: Msg[] };
type Me = { inboxes: Inbox[]; libraryOn: boolean; isAdmin: boolean; societyName: string };
type Member = { id: string; handle: string; name: string | null };

const input = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
const btn = 'rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50';
const when = (iso: string) => {
  const d = new Date(iso), now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
};
const who = (w: Thread['with']) => w.name || (w.handle ? `@${w.handle}` : w.guest ? 'Visitor' : 'Former member');
const send = async (url: string, method: string, body?: unknown) => {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { ok: r.ok, data: await r.json().catch(() => ({})) as Record<string, unknown> };
};

/** Basic formatting: paragraphs, line breaks, **bold**, *italic*, "- " lists and web addresses. No HTML. */
export function MessageText({ text }: { text: string }) {
  const inline = (s: string, key: string) => s.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|https?:\/\/[^\s)]+)/g).map((p, i) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={`${key}${i}`} className="font-semibold">{p.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(p)) return <em key={`${key}${i}`}>{p.slice(1, -1)}</em>;
    if (/^https?:\/\//.test(p)) return <a key={`${key}${i}`} href={p} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-300 underline break-all">{p}</a>;
    return p;
  });
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {text.split(/\n{2,}/).map((para, i) => {
        const lines = para.split('\n');
        if (lines.every(l => /^\s*[-•]\s+/.test(l))) return <ul key={i} className="list-disc space-y-0.5 pl-5">{lines.map((l, k) => <li key={k}>{inline(l.replace(/^\s*[-•]\s+/, ''), `${i}-${k}-`)}</li>)}</ul>;
        return <p key={i} className="whitespace-pre-line break-words">{inline(para, `${i}-`)}</p>;
      })}
    </div>
  );
}

function Composer({ placeholder, onSend, sendLabel = 'Send', note }: { placeholder: string; onSend: (body: string) => Promise<string | null>; sendLabel?: string; note?: React.ReactNode }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="space-y-1.5">
      <textarea value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={5000} placeholder={placeholder} className={input} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500">{note ?? <>Basic formatting: **bold**, *italic*, lines starting “- ” for a list. Web addresses become links.</>}</span>
        <button type="button" className={btn} disabled={busy || !text.trim()} onClick={async () => {
          setBusy(true); setError('');
          const err = await onSend(text);
          setBusy(false);
          if (err) setError(err); else setText('');
        }}>{busy ? 'Sending…' : sendLabel}</button>
      </div>
      {error && <p className="text-xs text-rose-300">{error}</p>}
    </div>
  );
}

function ThreadView({ sid, id, onChanged, onClose }: { sid: number; id: string; onChanged: () => void; onClose?: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [notice, setNotice] = useState('');
  const load = useCallback(() => fetch(`/api/societies/${sid}/messages/${id}`).then(r => r.ok ? r.json() : null).then(setD), [sid, id]);
  useEffect(() => { void load().then(onChanged); }, [load, onChanged]);
  if (!d) return <p className="p-4 text-sm text-slate-500">Loading…</p>;
  const t = d.thread;
  const reach = d.reach;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 p-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-slate-100">{t.subject}</h3>
          <p className="text-xs text-slate-400">
            {d.asStaff ? <>With <span className="text-slate-200">{who(t.with)}</span>{t.with.handle && t.with.name ? ` @${t.with.handle}` : ''}{t.with.guest && t.with.email ? ` · ${t.with.email} · not a member` : ''}</> : <>With the {TEAM[t.inbox]}</>}
            {t.title && <> · about <Link href={`/society/${sid}/library?book=${t.title.id}`} className="text-blue-400 hover:underline">{t.title.title}</Link></>}
            {t.hold_id && ' · with a reservation'}
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {d.asStaff && <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={async () => { await send(`/api/societies/${sid}/messages/${id}`, 'PATCH', { archived: !t.archived }); await load(); onChanged(); }}>{t.archived ? 'Move to inbox' : 'Archive'}</button>}
          {d.asStaff && <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={async () => { await send(`/api/societies/${sid}/messages/${id}`, 'PATCH', { unread: true }); onChanged(); onClose?.(); }}>Mark unread</button>}
          {onClose && <CloseButton onClick={onClose} />}
        </div>
      </div>
      <ul className="flex-1 space-y-3 overflow-y-auto p-3">
        {d.messages.map(m => {
          const ours = d.asStaff ? m.from_staff : !m.from_staff;
          return (
            <li key={m.id} className={`flex ${ours ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${ours ? 'bg-blue-600/20 text-slate-100' : 'bg-slate-800 text-slate-200'}`}>
                <p className="mb-1 text-[11px] text-slate-400">
                  {m.from_staff ? `${m.author ? (m.author.name || `@${m.author.handle}`) : 'The team'} · ${TEAM[t.inbox]}` : who(t.with)} · {when(m.created_at)}
                  {d.asStaff && m.from_staff && m.channels && <> · {m.channels.length ? `sent by ${m.channels.map(c => c === 'push' ? 'notification' : 'email').join(' and ')}` : <span className="text-amber-300">not delivered: they can only read it here</span>}</>}
                </p>
                <MessageText text={m.body} />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-slate-800 p-3">
        {notice && <p className="mb-1 text-xs text-emerald-300">{notice}</p>}
        <Composer placeholder={d.asStaff ? `Reply to ${who(t.with)}…` : `Reply to the ${TEAM[t.inbox]}…`}
          note={d.asStaff ? (reach && (reach.email || reach.push)
            ? <>Sent by {[reach.email && `email to ${reach.email}`, reach.push && 'notification'].filter(Boolean).join(' and ')}. Email replies come to your own address.</>
            : <span className="text-amber-300">They have no confirmed email and no notifications: they’ll see this only when they open their messages.</span>) : undefined}
          onSend={async body => {
            const r = await send(`/api/societies/${sid}/messages/${id}`, 'POST', { body });
            if (!r.ok) return String(r.data.error ?? 'Couldn’t send it');
            setNotice(d.asStaff ? (((r.data.channels as string[]) ?? []).length ? `Sent by ${((r.data.channels as string[])).map(c => c === 'push' ? 'notification' : 'email').join(' and ')}.` : 'Saved. They’ll see it when they open their messages.') : 'Sent.');
            await load(); onChanged(); return null;
          }} />
      </div>
    </div>
  );
}

function NewToMembers({ sid, inbox, onClose, onSent }: { sid: number; inbox: Inbox; onClose: () => void; onSent: (threadId: string | null, msg: string) => void }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [find, setFind] = useState('');
  const [subject, setSubject] = useState('');
  useEffect(() => { void fetch(`/api/societies/${sid}/members`).then(r => r.json()).then(d => setMembers(d.members ?? [])); }, [sid]);
  const f = find.toLowerCase();
  const shown = members.filter(m => !f || m.handle.toLowerCase().includes(f) || (m.name ?? '').toLowerCase().includes(f));
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between"><h3 className="text-base font-semibold text-slate-100">New message from the {TEAM[inbox]}</h3><CloseButton onClick={onClose} /></div>
      <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} className="accent-blue-500" />
        Every member ({members.length}): each gets their own copy, and their replies come back to the {TEAM[inbox]}</label>
      {!all && <>
        <input value={find} onChange={e => setFind(e.target.value)} placeholder="Find members" className={input} />
        <ul className="max-h-48 overflow-y-auto rounded-lg border border-slate-800 text-sm">
          {shown.map(m => <li key={m.id}><label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-slate-800/60">
            <input type="checkbox" checked={chosen.includes(m.id)} onChange={e => setChosen(e.target.checked ? [...chosen, m.id] : chosen.filter(x => x !== m.id))} className="accent-blue-500" />
            <span className="text-slate-200">{m.name || `@${m.handle}`}</span>{m.name && <span className="text-xs text-slate-500">@{m.handle}</span>}</label></li>)}
        </ul>
        <p className="text-xs text-slate-500">{chosen.length} chosen</p>
      </>}
      <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={150} placeholder="Subject" className={input} />
      <Composer placeholder="Your message…" sendLabel={all ? `Send to everyone` : `Send to ${chosen.length || '…'}`} onSend={async body => {
        if (!all && !chosen.length) return 'Choose who to send it to';
        if (all && !confirm(`Send this to all ${members.length} members?`)) return null;
        const r = await send(`/api/societies/${sid}/messages`, 'POST', { inbox, to: all ? 'all' : chosen, subject, body });
        if (!r.ok) return String(r.data.error ?? 'Couldn’t send it');
        const n = Number(r.data.sent), bad = Number(r.data.unreachable);
        onSent((r.data.threadId as string) ?? null, `Sent to ${n} ${n === 1 ? 'member' : 'members'}${bad ? `; ${bad} can only read it on new.vote (no email or notifications)` : ''}.`);
        return null;
      }} />
    </div>
  );
}

function NewToTeam({ sid, me, inbox: preset, titleId, onClose, onSent }: { sid: number; me: Me; inbox?: Inbox; titleId?: string; onClose: () => void; onSent: (threadId: string) => void }) {
  const choices: Inbox[] = me.libraryOn ? ['library', 'admins'] : ['admins'];
  const [inbox, setInbox] = useState<Inbox>(preset ?? choices[0]);
  const [subject, setSubject] = useState('');
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between"><h3 className="text-base font-semibold text-slate-100">Write to {me.societyName}</h3><CloseButton onClick={onClose} /></div>
      {!preset && choices.length > 1 && (
        <div className="flex gap-2 text-sm">{choices.map(c => <button key={c} type="button" onClick={() => setInbox(c)} className={`rounded-full px-3 py-1 ${inbox === c ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300'}`}>The {TEAM[c]}</button>)}</div>
      )}
      <p className="text-xs text-slate-500">Everyone on the {TEAM[inbox]} team can read it and reply. Replies come here, by notification, and by email if you have one.</p>
      <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={150} placeholder="Subject (optional)" className={input} />
      <Composer placeholder="Your message…" onSend={async body => {
        const r = await send(`/api/societies/${sid}/messages`, 'POST', { inbox, subject, body, titleId });
        if (!r.ok) return String(r.data.error ?? 'Couldn’t send it');
        onSent(String(r.data.threadId)); return null;
      }} />
    </div>
  );
}

/** A small "write to the team" form, for use inside other screens (a book's details, My books). */
export function WriteToTeam({ sid, inbox, titleId, label }: { sid: number; inbox: Inbox; titleId?: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { if (open && !me) void fetch(`/api/societies/${sid}/messages`).then(r => r.json()).then(d => setMe(d.me)); }, [open, me, sid]);
  if (sent) return <p className="text-xs text-emerald-300">Sent. <Link href={`/society/${sid}/messages?thread=${sent}`} className="underline">See the conversation</Link></p>;
  if (!open) return <button type="button" className="text-xs text-blue-400 hover:underline" onClick={() => setOpen(true)}>{label}</button>;
  return <div className="rounded-lg border border-slate-700 bg-slate-900/60">{me ? <NewToTeam sid={sid} me={me} inbox={inbox} titleId={titleId} onClose={() => setOpen(false)} onSent={setSent} /> : <p className="p-3 text-xs text-slate-500">Loading…</p>}</div>;
}

// The Messages page: a team's inbox (for librarians and Society Admins) and your own conversations.
export default function Messages({ sid, fixedInbox, initialThread, initialView, compose }: {
  sid: number; fixedInbox?: Inbox; initialThread?: string | null; initialView?: Inbox | 'mine'; compose?: Inbox | null;
}) {
  const [view, setView] = useState<Inbox | 'mine'>(fixedInbox ?? initialView ?? 'mine');
  const [me, setMe] = useState<Me | null>(null);
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [unread, setUnread] = useState<{ team: Partial<Record<Inbox, number>>; mine: number }>({ team: {}, mine: 0 });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<string | null>(initialThread ?? null);
  const [writing, setWriting] = useState<'team' | 'members' | null>(compose ? 'team' : null);
  const [notice, setNotice] = useState('');
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick(n => n + 1), []);

  useEffect(() => {
    const timer = setTimeout(async () => {
      const qs = view === 'mine' ? '' : `?${new URLSearchParams({ inbox: view, q, status })}`;
      const r = await fetch(`/api/societies/${sid}/messages${qs}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setThreads([]); return; }
      setMe(d.me); setThreads(d.threads ?? []); setUnread(d.unread ?? { team: {}, mine: 0 });
      // Someone on a team opening the page without choosing: their team's inbox
      if (!fixedInbox && !initialView && view === 'mine' && d.me?.inboxes?.length && !initialThread && tick === 0) setView(d.me.inboxes[0]);
    }, 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, view, q, status, tick]);

  const views = useMemo(() => [...(fixedInbox ? [fixedInbox] : (me?.inboxes ?? [])), ...(fixedInbox ? [] : ['mine' as const])], [me, fixedInbox]);
  const isTeam = view !== 'mine';
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {views.length > 1 && views.map(v => (
          <button key={v} type="button" onClick={() => { setView(v); setOpen(null); setWriting(null); }}
            className={`rounded-full px-3 py-1 text-sm ${view === v ? 'bg-blue-600 text-white' : 'border border-slate-700 text-slate-300'}`}>
            {v === 'mine' ? 'My messages' : `${TEAM[v]} inbox`}
            {(v === 'mine' ? unread.mine : unread.team[v] ?? 0) > 0 && <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">{v === 'mine' ? unread.mine : unread.team[v]}</span>}
          </button>
        ))}
        <span className="ml-auto flex flex-wrap gap-2">
          {isTeam && <button type="button" className={btn} onClick={() => { setWriting('members'); setOpen(null); }}>New message to members</button>}
          {!isTeam && me && <button type="button" className={btn} onClick={() => { setWriting('team'); setOpen(null); }}>Write to the Society</button>}
        </span>
      </div>
      {isTeam && (
        <div className="flex flex-wrap items-center gap-2">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search messages, names, books…" className={`${input} max-w-sm`} />
          <select value={status} onChange={e => setStatus(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-slate-100">
            <option value="open">Inbox</option><option value="unread">Unread</option><option value="archived">Archived</option><option value="all">All</option>
          </select>
        </div>
      )}
      {notice && <p className="text-sm text-emerald-300">{notice}</p>}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <ul className={`${open || writing ? 'hidden lg:block' : ''} max-h-[70vh] divide-y divide-slate-800 overflow-y-auto rounded-xl border border-slate-800`}>
          {threads?.map(t => (
            <li key={t.id}>
              <button type="button" onClick={() => { setOpen(t.id); setWriting(null); }}
                className={`block w-full px-3 py-2.5 text-left hover:bg-slate-800/50 ${open === t.id ? 'bg-slate-800/70' : ''}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className={`truncate text-sm ${t.unread ? 'font-semibold text-slate-100' : 'text-slate-300'}`}>{t.unread && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-blue-400" />}{isTeam ? who(t.with) : `The ${TEAM[t.inbox]}`}</span>
                  <span className="flex-shrink-0 text-[11px] text-slate-500">{when(t.last_at)}</span>
                </span>
                <span className="block truncate text-xs text-slate-300">{t.subject}{t.title ? ` · ${t.title.title}` : ''}</span>
                <span className="block truncate text-xs text-slate-500">{t.last.from_staff === isTeam ? 'You: ' : ''}{t.last.text}</span>
              </button>
            </li>
          ))}
          {threads && !threads.length && <li className="px-3 py-8 text-center text-sm text-slate-500">{isTeam ? (q ? 'No messages match.' : status === 'archived' ? 'Nothing archived.' : 'No messages.') : 'You haven’t written to the Society yet.'}</li>}
          {!threads && <li className="px-3 py-8 text-center text-sm text-slate-500">Loading…</li>}
        </ul>
        <div className={`${open || writing ? '' : 'hidden lg:block'} min-h-[20rem] overflow-hidden rounded-xl border border-slate-800`}>
          {writing === 'members' && isTeam ? <NewToMembers sid={sid} inbox={view as Inbox} onClose={() => setWriting(null)} onSent={(id, msg) => { setWriting(null); setNotice(msg); setOpen(id); refresh(); }} />
            : writing === 'team' && me ? <NewToTeam sid={sid} me={me} inbox={compose ?? undefined} onClose={() => setWriting(null)} onSent={id => { setWriting(null); setView('mine'); setOpen(id); refresh(); }} />
            : open ? <ThreadView key={open} sid={sid} id={open} onChanged={refresh} onClose={() => setOpen(null)} />
            : <p className="p-6 text-center text-sm text-slate-500">Choose a conversation.</p>}
        </div>
      </div>
    </div>
  );
}
