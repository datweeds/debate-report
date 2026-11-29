import type { Metadata } from 'next';
import { getSession } from '@/lib/auth';
import { lookupGuestInvite } from '@/lib/guestInvites';
import GuestInviteActions from '@/components/societies/GuestInviteActions';

export const metadata: Metadata = { title: 'Your invitation', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

// A personal invitation: one named person may look around a Society before joining.
export default async function GuestInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [inv, session] = await Promise.all([lookupGuestInvite(token), getSession().catch(() => null)]);
  const gone = !inv || inv.revoked_at || inv.status === 'closed' || new Date(inv.expires_at) < new Date();
  if (gone || inv.joined_at) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-xl font-semibold text-slate-100">{inv?.joined_at ? 'This invitation has been used' : 'This invitation isn’t valid'}</h1>
        <p className="mt-2 text-sm text-slate-400">{inv?.joined_at ? 'Its recipient has joined the Society.' : 'It may have expired or been withdrawn. Ask the person who sent it for a new one.'}</p>
      </div>
    );
  }
  const until = new Date(inv.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">{inv.inviter} invites you, {inv.recipient}, to</p>
      <h1 className="mt-1 text-3xl font-bold text-slate-100">{inv.society_name}</h1>
      {inv.hero_text && <p className="mt-2 text-lg text-slate-300">{inv.hero_text}</p>}
      {inv.hero_image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={inv.hero_image} alt="" className="mt-6 max-h-72 w-full rounded-2xl border border-slate-800 object-cover" />
      )}
      {inv.description && <p className="mt-6 whitespace-pre-line text-sm leading-relaxed text-slate-300">{inv.description}</p>}
      <p className="mt-6 text-xs text-slate-500">This invitation is just for you, and works until {until}. It opens on the first device you use it on.</p>
      <div className="mt-6"><GuestInviteActions token={token} signedIn={!!session} /></div>
    </div>
  );
}
