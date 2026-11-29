import Link from 'next/link';
import { loadSocietyPage } from '@/lib/societyPage';
import JoinSocietyButton from '@/components/societies/JoinSocietyButton';

// "Join this Society" for people looking around a Society they aren't in (About, Tasks,
// Meet, Polls; Discussions has its own). Not on the demo Society. Server component.
export default async function JoinPanel({ id, section, why, signedInOnly }: {
  id: string; section: string; why: string; signedInOnly?: boolean;
}) {
  const { society, session, access } = await loadSocietyPage(id);
  if (access.isMember || access.isModerator || access.isDemo || access.isGuest || access.closed || access.suspended) return null;
  if (!session && signedInOnly) return null;
  const here = `/society/${society.slug || society.id}/${section}`;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-500/25 bg-blue-500/5 px-5 py-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-100">Join {society.name}</p>
        <p className="mt-0.5 text-sm text-slate-400">{why}</p>
      </div>
      {session ? (
        <JoinSocietyButton societyId={society.id} loggedIn pending={access.pendingRequest} instant={access.visibility === 'public'} />
      ) : (
        <span className="flex gap-2">
          <Link href={`/login?next=${encodeURIComponent(here)}`} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">Log in</Link>
          <Link href={`/register?next=${encodeURIComponent(here)}`} className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800">Sign up</Link>
        </span>
      )}
    </div>
  );
}
