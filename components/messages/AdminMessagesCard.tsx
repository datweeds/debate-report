'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

// Manage society: the Society Admins' inbox, with how many conversations are unread.
export default function AdminMessagesCard({ societyId }: { societyId: number }) {
  const [unread, setUnread] = useState<{ admins?: number; library?: number } | null>(null);
  useEffect(() => { void fetch(`/api/societies/${societyId}/messages?inbox=admins&status=unread`).then(r => r.ok ? r.json() : null).then(d => setUnread(d?.unread?.team ?? {})); }, [societyId]);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-dr-card p-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-200">Messages</h2>
        <p className="text-xs text-slate-500">Members write to the Society Admins from the Society’s About page; you can write to one member, several or everyone. Every Society Admin sees these conversations. Replies go by email (answerable to your own address) and by notification.</p>
      </div>
      <Link href={`/society/${societyId}/messages?inbox=admins`} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500">
        Open messages{unread?.admins ? ` (${unread.admins} unread)` : ''}
      </Link>
    </div>
  );
}
