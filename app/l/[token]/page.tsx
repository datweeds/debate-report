import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { getSocietyAccess } from '@/lib/societies';
import { linkSociety } from '@/lib/library/server';
import LinkLibrary from '@/components/library/LinkLibrary';

export const metadata: Metadata = { title: 'Library', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

// A Society's library, opened with its library link: anyone can search it; borrowing means joining.
export default async function LibraryLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const soc = await linkSociety(token);
  if (!soc) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-100">This library link doesn’t work any more</h1>
        <p className="mt-2 text-sm text-slate-400">It may have expired or been replaced. Ask the Society for a new one.</p>
        <Link href="/" className="mt-4 inline-block text-sm text-blue-400 hover:underline">new.vote</Link>
      </div>
    );
  }
  const session = await getSession().catch(() => null);
  const access = session ? await getSocietyAccess(session, soc.id) : null;
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={null}>
        <LinkLibrary token={token} society={{ id: soc.id, name: soc.name, visibility: soc.visibility as 'public' | 'apply' | 'invite' }}
          loggedIn={!!session} isMember={!!(access?.isMember || access?.isModerator)} pending={!!access?.pendingRequest} />
      </Suspense>
    </div>
  );
}
