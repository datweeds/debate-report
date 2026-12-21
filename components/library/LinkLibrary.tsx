'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Catalogue, { type CatalogueData } from './Catalogue';
import TitleDialog from './TitleDialog';
import { btn, send, type Swatch } from './shared';

type Soc = { id: number; name: string; visibility: 'public' | 'apply' | 'invite' };

// The library link: browse and search a Society's catalogue without an account. To borrow, join the Society.
export default function LinkLibrary({ token, society, loggedIn, isMember, pending }: { token: string; society: Soc; loggedIn: boolean; isMember: boolean; pending: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const openId = sp.get('book');
  const [tags, setTags] = useState<Swatch[]>([]);
  const open = (id: string | null) => router.replace(id ? `${pathname}?book=${id}` : pathname, { scroll: false });

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-lime-300/80">Library</p>
        <h1 className="text-2xl font-semibold text-slate-100">{society.name}</h1>
        <p className="text-sm text-slate-400">
          Search the library’s books and see what’s on the shelf.{' '}
          {isMember ? <>You’re a member: <Link href={`/society/${society.id}/library`} className="text-blue-400 hover:underline">open the library in the Society</Link> to reserve books.</>
            : <>Books are lent to members of {society.name}: open a book to see how to join.</>}
        </p>
      </header>
      <Catalogue base={`/api/library/${token}`} onOpen={t => open(t.id)} onData={(d: CatalogueData) => setTags(d.tags ?? [])} />
      {openId && <TitleDialog detailUrl={`/api/library/${token}?book=${openId}`} tags={tags} onClose={() => open(null)}
        borrowAction={<div className="space-y-2"><JoinToBorrow society={society} token={token} titleId={openId} loggedIn={loggedIn} isMember={isMember} pending={pending} />
          {!isMember && <AskLibrarian token={token} titleId={openId} loggedIn={loggedIn} />}</div>} />}
      <p className="pt-4 text-center text-xs text-slate-500">A library on <Link href="/" className="hover:underline">new.vote</Link>. Who has borrowed a book is never shown here.</p>
    </div>
  );
}

// A question for the librarians, from anyone with the library link: replies come by email.
function AskLibrarian({ token, titleId, loggedIn }: { token: string; titleId: string; loggedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [text, setText] = useState('');
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState('');
  const input = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
  if (state === 'sent') return <p className="text-xs text-emerald-300">Sent to the librarians. They’ll reply by email.</p>;
  if (!open) return <button type="button" className="text-xs text-blue-400 hover:underline" onClick={() => setOpen(true)}>Ask the librarian about this book</button>;
  return (
    <div className="space-y-2 rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-sm">
      <p className="text-xs text-slate-400">The librarians will reply by email{loggedIn ? ' to the address on your account' : ''}.</p>
      {!loggedIn && <div className="grid gap-2 sm:grid-cols-2"><input value={name} onChange={e => setName(e.target.value)} placeholder="Your name" className={input} />
        <input value={email} onChange={e => setEmail(e.target.value)} type="email" placeholder="Your email" className={input} /></div>}
      <input value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={5000} placeholder="Your question" className={input} />
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <button type="button" className={btn} disabled={state === 'busy' || !text.trim()} onClick={async () => {
        setState('busy'); setError('');
        const r = await send(`/api/library/${token}/message`, 'POST', { name, email, body: text, titleId, website });
        if (r.ok) setState('sent'); else { setState('idle'); setError(String(r.data.error ?? 'Couldn’t send it')); }
      }}>{state === 'busy' ? 'Sending…' : 'Send'}</button>
    </div>
  );
}

function JoinToBorrow({ society, token, titleId, loggedIn, isMember, pending }: { society: Soc; token: string; titleId: string; loggedIn: boolean; isMember: boolean; pending: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'busy' | 'requested' | 'error'>(pending ? 'requested' : 'idle');
  const [error, setError] = useState('');
  const here = `/l/${token}?book=${titleId}`;
  const inSociety = `/society/${society.id}/library?book=${titleId}`;
  const box = (children: React.ReactNode) => <div className="space-y-2 rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-sm text-slate-300">{children}</div>;

  if (isMember) return box(<><p>You’re a member of {society.name}.</p><Link href={inSociety} className={btn}>Reserve it in the Society’s library</Link></>);
  if (society.visibility === 'invite') return box(<p>To borrow books, join {society.name}. It’s open by invitation: ask a librarian or a member to invite you.</p>);
  if (!loggedIn) return box(<>
    <p>To borrow books, join {society.name}. First make a free new.vote account, or log in.</p>
    <div className="flex flex-wrap gap-2"><Link href={`/register?next=${encodeURIComponent(here)}`} className={btn}>Make an account</Link>
      <Link href={`/login?next=${encodeURIComponent(here)}`} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500">Log in</Link></div>
  </>);
  if (state === 'requested') return box(<p>You’ve asked to join {society.name}. Once a Society Admin accepts, you can reserve and borrow books.</p>);
  return box(<>
    <p>To borrow books, join {society.name}.{society.visibility === 'apply' ? ' A Society Admin will look at your request.' : ''}</p>
    <button type="button" className={btn} disabled={state === 'busy'} onClick={async () => {
      setState('busy');
      const r = await send(`/api/societies/${society.id}/join`, 'POST', {});
      if (!r.ok) { setState('error'); setError(String(r.data.error ?? 'Couldn’t join')); return; }
      if (r.data.joined) router.push(inSociety); else setState('requested');
    }}>{society.visibility === 'public' ? `Join ${society.name} and reserve it` : `Ask to join ${society.name}`}</button>
    {error && <p className="text-xs text-rose-300">{error}</p>}
  </>);
}
