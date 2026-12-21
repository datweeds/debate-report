'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Catalogue, { type CatalogueData } from './Catalogue';
import TitleDialog from './TitleDialog';
import BookEditor from './BookEditor';
import AnalyticsPanel from './AnalyticsPanel';
import ManagePanel from './ManagePanel';
import { HoldsPanel, LoansPanel, MyBooks } from './LoansPanel';
import Messages from '@/components/messages/Messages';
import { btn, type Me, type Settings, type Swatch, type Title } from './shared';

type Tab = 'catalogue' | 'mine' | 'loans' | 'holds' | 'messages' | 'analytics' | 'manage';

// A Society's Library tab. Members: the catalogue and their own books. Librarians: also loans,
// reservations, analytics and managing the library.
export default function LibraryApp({ sid }: { sid: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'catalogue';
  const openId = sp.get('book');
  const [me, setMe] = useState<Me | null>(null);
  const [tags, setTags] = useState<Swatch[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<Title | 'new' | null>(null);
  const [savedTick, setSavedTick] = useState(0);   // reopens a book's details after it's edited
  const reload = useCallback(() => setReloadKey(k => k + 1), []);

  const go = useCallback((next: { tab?: Tab; book?: string | null }) => {
    const p = new URLSearchParams(sp.toString());
    if (next.tab !== undefined) { if (next.tab === 'catalogue') p.delete('tab'); else p.set('tab', next.tab); }
    if (next.book !== undefined) { if (next.book) p.set('book', next.book); else p.delete('book'); }
    const qs = p.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
  }, [pathname, router, sp]);

  // Tags and settings also come with every search; fetched here too so the other tabs have them
  useEffect(() => { void fetch(`/api/societies/${sid}/library/tags`).then(r => r.json()).then(d => setTags(d.tags ?? [])); }, [sid, reloadKey]);
  const onData = useCallback((d: CatalogueData) => { if (d.me) setMe(d.me); if (d.tags) setTags(d.tags); if (d.settings) setSettings(d.settings); }, []);

  const tabs: [Tab, string][] = [['catalogue', 'Catalogue'], ...(me && !me.readOnly ? [['mine', 'My books']] as [Tab, string][] : []),
    ...(me?.isLibrarian ? [['loans', 'Loans'], ['holds', 'Reservations'], ['messages', 'Messages'], ['analytics', 'Analytics'], ['manage', 'Manage']] as [Tab, string][] : [])];
  const open = (id: string) => go({ book: id });

  return (
    <div className="space-y-4 pt-4">
      {/* Stays in view below the site header (4rem) while you scroll */}
      <div className="sticky top-16 z-30 -mx-1 flex h-12 items-center gap-1 overflow-x-auto border-b border-slate-800 bg-dr-base px-1 [scrollbar-width:none]">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" onClick={() => go({ tab: k })} aria-current={tab === k ? 'page' : undefined}
            className={`flex-shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm ${tab === k ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'}`}>{l}</button>
        ))}
        {me?.isLibrarian && <button type="button" className={`${btn} ml-auto flex-shrink-0 whitespace-nowrap`} onClick={() => setEditing('new')}>+ Add a book</button>}
      </div>

      {tab === 'catalogue' && <Catalogue base={`/api/societies/${sid}/library`} reloadKey={reloadKey} onOpen={t => open(t.id)} onData={onData} stickyTop={112} />}
      {tab === 'mine' && <MyBooks sid={sid} onOpen={open} reloadKey={reloadKey} onChanged={reload} />}
      {tab === 'loans' && me?.isLibrarian && <LoansPanel sid={sid} onOpen={open} reloadKey={reloadKey} onChanged={reload} />}
      {tab === 'holds' && me?.isLibrarian && <HoldsPanel sid={sid} onOpen={open} reloadKey={reloadKey} onChanged={reload} />}
      {tab === 'messages' && me?.isLibrarian && <Messages sid={sid} fixedInbox="library" initialThread={sp.get('thread')} />}
      {tab === 'analytics' && me?.isLibrarian && <AnalyticsPanel sid={sid} onOpen={open} reloadKey={reloadKey} />}
      {tab === 'manage' && me?.isLibrarian && <ManagePanel sid={sid} me={me} settings={settings} tags={tags} onChanged={reload} />}
      {tab !== 'catalogue' && !me && <Catalogue base={`/api/societies/${sid}/library`} reloadKey={reloadKey} onOpen={t => open(t.id)} onData={onData} stickyTop={112} />}

      {openId && <TitleDialog key={`${openId}-${savedTick}`} detailUrl={`/api/societies/${sid}/library/titles/${openId}`} sid={sid} me={me} tags={tags}
        loanDays={settings?.loan_days} onClose={() => go({ book: null })} onChanged={reload} onEdit={t => setEditing(t)} />}
      {editing && <BookEditor sid={sid} tags={tags} existing={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
        onOpenTitle={id => { setEditing(null); open(id); }}
        onSaved={id => { setEditing(null); setSavedTick(n => n + 1); reload(); open(id); }} />}
    </div>
  );
}
