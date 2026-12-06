'use client';

import Link from 'next/link';

// Shown in place of an error when an AI feature needs a paid plan: what it needs, and how to get it.
// Plans belong to whoever owns the Society, so only the owner is sent to upgrade; anyone else is asked
// to tell a Society Admin.

export type PlanBlock = { error: string; upgrade: true; canUpgrade?: boolean };

/** True for a server reply refusing an AI feature because of the Society's plan (HTTP 402, upgrade: true). */
export const isPlanBlock = (d: unknown): d is PlanBlock =>
  !!d && typeof d === 'object' && (d as { upgrade?: unknown }).upgrade === true && typeof (d as { error?: unknown }).error === 'string';

export default function UpgradeInvite({ block }: { block: PlanBlock }) {
  return (
    <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-left text-sm">
      <p className="font-semibold text-amber-100"><span aria-hidden>✨ </span>{block.error}</p>
      <p className="mt-1 text-amber-200/80">
        {block.canUpgrade
          ? 'Upgrade your plan to use AI features in every Society you run.'
          : 'Ask the Society Admin who runs this Society about upgrading its plan.'}
      </p>
      <Link href={block.canUpgrade ? '/dashboard/billing' : '/pricing'}
        className="mt-2 inline-block rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-amber-400">
        {block.canUpgrade ? 'See plans and upgrade' : 'See what the plans include'}
      </Link>
    </div>
  );
}
