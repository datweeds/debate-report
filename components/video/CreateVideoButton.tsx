'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

// "Create video" in the Chamber, for Society Admins of a Society with Video Studio switched on
export default function CreateVideoButton({ societyId, societyRef, debateId }: { societyId: number; societyRef: string; debateId: string }) {
  const [can, setCan] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch(`/api/societies/${societyId}/videos/can`).then(r => r.ok ? r.json() : { can: false }).then(j => { if (live) setCan(!!j.can); }).catch(() => {});
    return () => { live = false; };
  }, [societyId]);
  if (!can) return null;
  return (
    <Link href={`/society/${societyRef}/videos?new=${debateId}`} title="Make a narrated video of this debate"
      className="flex items-center gap-1 rounded px-2 py-1.5 text-xs font-bold bg-slate-800 text-slate-400 hover:bg-slate-700 hover:text-slate-200 transition-colors">
      <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
      </svg>
      <span className="hidden sm:inline">Create video</span>
    </Link>
  );
}
