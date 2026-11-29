import Link from 'next/link';

// Shown to someone previewing a Society with a personal invitation.
export default function GuestBanner({ name, until, here }: { name: string; until: string | null; here: string }) {
  const day = until ? new Date(until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : null;
  const next = encodeURIComponent(here);
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
      <span>You&apos;re looking around <strong>{name}</strong> as a guest{day ? `, until ${day}` : ''}. To take part, create a username and you&apos;ll join straight away.</span>
      <span className="flex gap-2">
        <Link href={`/register?next=${next}`} className="rounded-md border border-emerald-400/50 px-2 py-0.5 font-semibold hover:bg-emerald-500/20">Create a username</Link>
        <Link href={`/login?next=${next}`} className="rounded-md px-2 py-0.5 hover:underline">Log in</Link>
      </span>
    </div>
  );
}
