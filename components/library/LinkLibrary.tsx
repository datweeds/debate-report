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
        borrowAction={<JoinToBorrow society={society} token={token} titleId={openId} loggedIn={loggedIn} isMember={isMember} pending={pending} />} />}
      <p className="pt-4 text-center text-xs text-slate-500">A library on <Link href="/" className="hover:underline">new.vote</Link>. Who has borrowed a book is never shown here.</p>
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
