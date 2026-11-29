import Link from 'next/link';
import { warningsFor } from '@/lib/holds';
import { enforcementOn } from '@/lib/plans';
import { loadSocietyPage } from '@/lib/societyPage';
import SocietyFrame from '@/components/societies/SocietyFrame';
import BreakGlassBanner from '@/components/societies/BreakGlassBanner';
import LockedBanner from '@/components/societies/LockedBanner';
import DemoBanner from '@/components/societies/DemoBanner';
import GuestBanner from '@/components/societies/GuestBanner';
import AdminOfferBanner from '@/components/societies/AdminOfferBanner';
import { guestUntil } from '@/lib/guestInvites';

// 'none' | 'unconfirmed' | 'ok': the Society's contact email, or its owner's account email
const contactState = async (id: number) => {
  const { societyContact } = await import('@/lib/adminObligations');
  const c = await societyContact(id);
  return !c.email ? 'none' : c.verified ? 'ok' : 'unconfirmed';
};
import { isUnlocked } from '@/lib/masterKey';

// Frame for a Society's sections. The Society's name is the page's top title
// (in the site header); below it, the section tabs, then the section itself.
export default async function SocietyLayout({ children, params }: {
  children: React.ReactNode; params: Promise<{ id: string }>;
}) {
  const { society, access, session } = await loadSocietyPage((await params).id);
  const warnings = access.isModerator && !access.held && await enforcementOn() ? await warningsFor(society.id) : [];
  return (
    <div className="px-4 sm:px-6 lg:px-10 pt-2 pb-8 max-w-[1800px] mx-auto">
      {access.breakGlass && <BreakGlassBanner societyId={society.id} until={access.breakGlass} />}
      {access.visibility !== 'public' && !isUnlocked() && <LockedBanner />}
      {access.suspended && (
        <p className="mb-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          This Society has been <strong>suspended</strong> by the new.vote team{access.isModerator ? ` on ${new Date(access.suspended.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}: nothing new can be added for now.
          {access.isModerator && <> Reason: {access.suspended.reason}. <Link href="/contact" className="font-semibold text-blue-300 hover:underline">Contact the new.vote team</Link> to resolve it.</>}
        </p>
      )}
      {access.isModerator && await (async () => {
        const state = await contactState(society.id);
        if (state === 'ok') return null;
        return (
          <p className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {state === 'none'
              ? 'This Society has no contact email, and its owner has no account email, so the new.vote team can’t reach you about reports or safety. '
              : 'This Society’s contact email (or its owner’s account email) isn’t confirmed yet: open the link we emailed, or send a new one. '}
            <Link href={`/dashboard/societies?society=${society.id}`} className="font-semibold text-blue-300 hover:underline">{state === 'none' ? 'Add one in Manage society' : 'Manage society'}</Link>
          </p>
        );
      })()}
      {access.isDemo && <DemoBanner loggedIn={!!session} />}
      {access.isGuest && <GuestBanner name={society.name} until={await guestUntil(society.id)} here={`/society/${society.slug || society.id}/about`} />}
      {access.closed && (
        <p className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          This Society is <strong>closed</strong>: only its Society Admins can see it.{' '}
          <Link href={`/dashboard/societies?society=${society.id}`} className="font-semibold text-blue-300 hover:underline">Reopen it in Manage society</Link>
        </p>
      )}
      {access.held && (
        <p className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          This Society is <strong>read-only</strong> for now: it’s over the number of Societies its owner’s plan covers.
          Everything can still be read and exported.{' '}
          {access.isModerator && <Link href="/dashboard/billing" className="font-semibold text-blue-300 hover:underline">Plans &amp; billing</Link>}
        </p>
      )}
      {warnings.map(w => (
        <p key={w.measure} className={`mb-2 rounded-lg border px-3 py-2 text-xs ${w.level === 100 ? 'border-rose-500/30 bg-rose-500/10 text-rose-200' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
          {w.text}{' '}<Link href="/dashboard/billing" className="font-semibold text-blue-300 hover:underline">Upgrade the plan</Link>
        </p>
      ))}
      <SocietyFrame
        societyId={society.id}
        slug={society.slug}
        disabled={access.disabled}
        loggedIn={access.isMember || access.isModerator || access.visibility === 'public'}
        manage={access.isModerator ? (
          <Link href={`/dashboard/societies?society=${society.id}`} className="text-xs text-blue-400 hover:text-blue-300">Manage society →</Link>
        ) : null}
      />
      <div className="mt-6">{session && access.isMember && !access.isModerator && <AdminOfferBanner societyId={society.id} />}{children}</div>
    </div>
  );
}
