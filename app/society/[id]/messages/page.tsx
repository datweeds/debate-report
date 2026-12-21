import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Messages from '@/components/messages/Messages';
import { loadSocietyPage } from '@/lib/societyPage';

export const metadata: Metadata = { title: 'Messages', robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ inbox?: string; thread?: string; compose?: string }> };
const asInbox = (v?: string) => (v === 'library' || v === 'admins' ? v : undefined);

// Messages between members and the Society's teams (Library, Society Admins). Members only.
export default async function SocietyMessagesPage({ params, searchParams }: Props) {
  const { society, access } = await loadSocietyPage((await params).id);
  if (!access.isMember && !access.isModerator) redirect(`/society/${society.id}/about`);
  const sp = await searchParams;
  return (
    <div className="space-y-3 pt-4">
      <div>
        <h1 className="text-lg font-semibold text-slate-100">Messages</h1>
        <p className="text-xs text-slate-500">Between members and the Society’s teams. Everyone on a team (the librarians, or the Society Admins) sees its messages, so nothing depends on one person.</p>
      </div>
      <Suspense fallback={null}>
        <Messages sid={society.id} initialThread={sp.thread ?? null} initialView={asInbox(sp.inbox)} compose={asInbox(sp.compose) ?? null} />
      </Suspense>
    </div>
  );
}
