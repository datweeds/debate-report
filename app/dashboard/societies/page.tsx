'use client';

import { joinedViaLabel } from '@/lib/joinedVia';

import { TOPIC_OPTIONS, topicLabel, useTopicCounts } from '@/components/societies/societyFind';
import PlaceSearch from '@/components/areas/PlaceSearch';
import { RichField } from '@/components/tasks/shared';
import { plainToHtml } from '@/lib/richText';
import AgeConcernsCard from '@/components/societies/AgeConcernsCard';
import ObligationsGate, { ObligationsBox } from '@/components/societies/ObligationsGate';
import InvitationsCard, { ShareInvitation } from '@/components/societies/InvitationsCard';
import { useAreaIndex, LEVEL_LABEL } from '@/components/areas/myArea';
import PlanCard from '@/components/PlanCard';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import SocietyImageField from '@/components/societies/SocietyImageField';
import StockImagePicker from '@/components/societies/StockImagePicker';
import AlertsSummaryCard from '@/components/societies/AlertsSummaryCard';
import SocietyAiCard from '@/components/societies/SocietyAiCard';
import FeaturesCard from '@/components/societies/FeaturesCard';
import ExtensionsCard from '@/components/societies/ExtensionsCard';
import AdminMessagesCard from '@/components/messages/AdminMessagesCard';
import LinkedSocietiesCard from '@/components/links/LinkedSocietiesCard';
import NewsCard from '@/components/societies/NewsCard';
import WebAddressField from '@/components/societies/WebAddressField';
import AccessLogCard from '@/components/societies/AccessLogCard';
import LifecycleCard from '@/components/societies/LifecycleCard';
import { SettingsFold, SettingsGroup } from '@/components/societies/SettingsFold';

type Visibility = 'public' | 'apply' | 'invite';

type SocietyRow = {
  id: number; name: string; visibility: Visibility; hero_text: string | null;
  member_count: number; pending_requests: number; debate_count: number; status: string | null; purge_after?: string | null;
};

type Detail = {
  contact?: { email: string | null; verified: boolean; source: 'society' | 'owner' | 'none' };
  society: { id: number; name: string; visibility: Visibility; hero_text: string | null; hero_image: string | null; description: string | null; contact_email: string | null; is_default: boolean; disabled_sections: string[]; subdomain: string | null; allow_sealed: boolean; allow_calendar_feeds?: boolean; status: string | null; purge_after?: string | null; is_demo: boolean; topics: string[]; invite_message: string | null; contact_email_verified_at: string | null; area: { id: string; label: string; level: string } | null };
  members: { user_id: string; joined_at: string; joined_via?: string | null; invite_label?: string | null; user_handle: string | null; user_full_name: string | null; is_moderator: boolean; admin_offered?: boolean; under18?: boolean | null; confirmed_adult?: boolean | null }[];
  requests: { id: string; user_id: string; message: string | null; created_at: string; user_handle: string | null; user_full_name: string | null; under18?: boolean | null }[];
  invites: { id: string; label: string | null; created_at: string; expires_at: string | null; revoked_at: string | null; use_count: number; last_used_at: string | null }[];
  me: string;
  owner: string | null;
};

const VIS_OPTIONS: { value: Visibility; label: string; hint: string }[] = [
  { value: 'public', label: 'Public', hint: 'Anyone can see the Society and its public debates.' },
  { value: 'apply',  label: 'Apply',  hint: 'Listed to everyone. Non-members see a summary and can ask to join; you approve requests.' },
  { value: 'invite', label: 'Invite', hint: 'Hidden. Only people who join through an invite link you send can see it.' },
];

const inputCls = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder-slate-600 focus:border-blue-500 focus:outline-none';
const fmt = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function ManageSocietiesPage() {
  return <Suspense fallback={null}><ManageSocieties /></Suspense>;
}

function ManageSocieties() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get('society') ? Number(params.get('society')) : null;
  const creating = params.get('new') === '1';

  const [list, setList] = useState<{ societies: SocietyRow[]; canCreate: boolean } | null>(null);

  useEffect(() => {
    if (!loading && !user) router.push('/login?next=/dashboard/societies');
  }, [loading, user, router]);

  const loadList = useCallback(async () => {
    const r = await fetch('/api/manage/societies');
    setList(r.ok ? await r.json() : { societies: [], canCreate: false });
  }, []);
  useEffect(() => { if (user) loadList(); }, [user, loadList]);

  // Open the first Society by default
  useEffect(() => {
    if (list && !selected && !creating && list.societies.length) {
      router.replace(`/dashboard/societies?society=${list.societies[0].id}`);
    }
  }, [list, selected, creating, router]);

  if (loading || !user) return null;

  return (
    <div className="px-4 sm:px-8 py-8 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-100">Manage Societies</h1>
        <p className="text-sm text-slate-500 mt-1">Create and run the Societies you moderate: details, who can see them, and their members.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="space-y-2">
          {list === null ? (
            <div className="h-20 rounded-xl bg-slate-800/40 animate-pulse" />
          ) : (
            <>
              {list.canCreate && (
                <button onClick={() => router.replace('/dashboard/societies?new=1')}
                  className={`w-full rounded-xl border border-dashed px-3 py-2.5 text-sm font-medium transition-colors ${
                    creating ? 'border-blue-500/60 text-blue-300 bg-blue-500/10' : 'border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500'
                  }`}>
                  + New Society
                </button>
              )}
              {list.societies.length > 0 && (
                <h2 className={`text-xs font-semibold uppercase tracking-wide text-slate-500 px-1 ${list.canCreate ? 'pt-3' : ''}`}>My Societies</h2>
              )}
              {list.societies.map(s => (
                <button key={s.id} onClick={() => router.replace(`/dashboard/societies?society=${s.id}`)}
                  className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors ${
                    s.id === selected ? 'border-blue-500/60 bg-blue-500/10' : 'border-slate-800 bg-dr-card hover:border-slate-700'
                  }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-slate-200 truncate">{s.name}</span>
                    {s.purge_after
                      ? <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 text-[10px] font-semibold text-rose-300" title={`Erased on ${new Date(s.purge_after).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`}>Deletion requested</span>
                      : s.status === 'closed' && <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-semibold text-amber-300">Closed</span>}
                    {s.pending_requests > 0 && (
                      <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">{s.pending_requests}</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {VIS_OPTIONS.find(v => v.value === s.visibility)?.label} · {s.member_count} members · {s.debate_count} debates
                  </p>
                </button>
              ))}
              {list.societies.length === 0 && !list.canCreate && (
                <p className="text-sm text-slate-500 rounded-xl border border-slate-800 bg-dr-card p-4">You don&apos;t moderate any Societies.</p>
              )}
            </>
          )}
        </aside>

        <section className="min-w-0">
          {creating ? (
            <CreateSociety onCreated={async id => { await loadList(); router.replace(`/dashboard/societies?society=${id}`); }} />
          ) : selected ? (
            <ObligationsGate><SocietyEditor key={selected} id={selected} onChanged={loadList} /></ObligationsGate>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Card({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-dr-card p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-sm font-semibold text-slate-200">{title}</h2>
        {right}
      </div>
      {children}
    </div>
  );
}

function VisibilityPicker({ value, onChange }: { value: Visibility; onChange: (v: Visibility) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {VIS_OPTIONS.map(o => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
            value === o.value ? 'border-blue-500/60 bg-blue-500/10 text-blue-200' : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
          }`}>
          <p className="text-sm font-medium">{o.label}</p>
          <p className="text-xs opacity-75 mt-0.5 leading-snug">{o.hint}</p>
        </button>
      ))}
    </div>
  );
}

function CreateSociety({ onCreated }: { onCreated: (id: number) => void }) {
  // First Society: agree to the Society Admin procedure
  const [mustAgree, setMustAgree] = useState(false);
  const [agree, setAgree] = useState(false);
  const [obligations, setObligations] = useState<string[] | null>(null);
  useEffect(() => {
    fetch('/api/manage/societies').then(r => r.ok ? r.json() : null).then(d => setMustAgree(!!d && !d.procedureAgreed)).catch(() => {});
    fetch('/api/me/admin-obligations').then(r => r.ok ? r.json() : null).then(d => setObligations(d?.obligations ?? null)).catch(() => {});
  }, []);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugOk, setSlugOk] = useState(false);
  const [visibility, setVisibility] = useState<Visibility>('public');
  // Suggest an address from the name until the moderator types their own
  useEffect(() => {
    if (slugEdited || name.trim().length < 3) return;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/manage/societies/slug?suggest=${encodeURIComponent(name)}`);
      if (r.ok) setSlug((await r.json()).slug);
    }, 300);
    return () => clearTimeout(t);
  }, [name, slugEdited]);
  const [heroText, setHeroText] = useState('');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  // The image: a free picture from the finder, or the creator's own file (sent once the Society exists)
  const [picture, setPicture] = useState<{ id: number; tags: string } | null>(null);
  const [ownFile, setOwnFile] = useState<{ file: File; url: string } | null>(null);
  const [imageError, setImageError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  function chooseFile(f: File | undefined) {
    if (fileRef.current) fileRef.current.value = '';
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { setImageError('Please choose a JPEG, PNG or WebP image'); return; }
    if (f.size > 5 * 1024 * 1024) { setImageError('Image must be 5 MB or smaller'); return; }
    setImageError('');
    if (ownFile) URL.revokeObjectURL(ownFile.url);
    setOwnFile({ file: f, url: URL.createObjectURL(f) });
    setPicture(null);
  }
  function clearImage() {
    if (ownFile) URL.revokeObjectURL(ownFile.url);
    setOwnFile(null); setPicture(null); setImageError('');
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError('');
    const r = await fetch('/api/manage/societies', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, slug, visibility, hero_text: heroText, description, agreeProcedure: agree, contact_email: contactEmail }),
    });
    const d = await r.json();
    setSaving(false);
    if (!r.ok) { if (d.needsAgreement) setMustAgree(true); setError(d.error ?? 'Could not create the Society'); return; }
    if (ownFile) {
      const fd = new FormData();
      fd.append('image', ownFile.file);
      const u = await fetch(`/api/manage/societies/${d.id}/image`, { method: 'POST', body: fd }).catch(() => null);
      if (!u?.ok) {
        const ue = await u?.json().catch(() => ({})) ?? {};
        window.alert(`Your Society has been created, but the image couldn't be used${ue.error ? `: ${ue.error}` : ''}. You can add an image in its settings.`);
      }
    } else if (picture) {
      await fetch(`/api/manage/societies/${d.id}/image/stock`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: picture.id }),
      }).catch(() => null);
    }
    onCreated(d.id);
  }

  return (
    <form onSubmit={create}>
      <Card title="New Society">
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Name</label>
            <input value={name} onChange={e => setName(e.target.value)} required minLength={3} maxLength={120} className={inputCls} placeholder="e.g. Edinburgh Climate Forum" />
          </div>
          <WebAddressField value={slug} onChange={v => { setSlug(v); setSlugEdited(true); }} onValidity={setSlugOk}
            note="Choose carefully: this is how members will find and share your Society." />
          <div>
            <label className="block text-xs text-slate-400 mb-1">Who can see it</label>
            <VisibilityPicker value={visibility} onChange={setVisibility} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Hero text <span className="text-slate-600">(one line under the name)</span></label>
            <input value={heroText} onChange={e => setHeroText(e.target.value)} maxLength={300} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Description</label>
            <textarea value={description} onChange={e => setDescription(e.target.value)} rows={5} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Contact email <span className="text-slate-600">(optional: leave blank to use your own account email. Never shown publicly: the new.vote team uses it to reach you about reports or safety)</span></label>
            <input type="email" value={contactEmail} onChange={e => setContactEmail(e.target.value)} maxLength={200} className={inputCls} placeholder="e.g. hello@yoursociety.org" />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Image <span className="text-slate-600">(optional: upload your own, or find a free picture)</span></label>
            {(picture || ownFile) && (
              <div className="mb-2 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ownFile ? ownFile.url : `/api/stock-images/thumb/${picture!.id}`} alt={ownFile ? ownFile.file.name : picture!.tags} className="h-20 w-32 rounded-lg border border-slate-700 object-cover" />
                <button type="button" onClick={clearImage} className="text-xs text-rose-500 hover:text-rose-400">Remove</button>
              </div>
            )}
            <div className="mb-2 flex items-center gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
                onChange={e => chooseFile(e.target.files?.[0])} />
              <button type="button" onClick={() => fileRef.current?.click()}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-slate-100 transition-colors">
                {ownFile ? 'Choose a different file' : 'Upload image'}
              </button>
              <span className="text-[11px] text-slate-600">JPEG, PNG or WebP, up to 5 MB</span>
            </div>
            {imageError && <p className="mb-2 text-xs text-rose-400">{imageError}</p>}
            <StockImagePicker label={picture ? 'Choose a different image' : 'Find an image'} initialText={`${name} ${heroText}`}
              onPick={async h => { if (ownFile) URL.revokeObjectURL(ownFile.url); setOwnFile(null); setImageError(''); setPicture({ id: h.id, tags: h.tags }); return null; }} />
          </div>
          <p className="text-xs text-slate-500">You&apos;ll be its Society Admin.</p>
          {mustAgree && obligations && <ObligationsBox obligations={obligations} tick={agree} setTick={setAgree} inline />}
          {error && <p className="text-xs text-rose-400">{error}</p>}
          <button type="submit" disabled={saving || name.trim().length < 3 || !slugOk || (mustAgree && !agree)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">
            {saving ? 'Creating…' : 'Create Society'}
          </button>
        </div>
      </Card>
    </form>
  );
}

function SocietyEditor({ id, onChanged }: { id: number; onChanged: () => void }) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', slug: '', visibility: 'public' as Visibility, hero_text: '', description: '', contact_email: '', topics: [] as string[] });
  const [slugOk, setSlugOk] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // Result of the last "Save details", shown beside the button until the next edit.
  const [saveResult, setSaveResult] = useState<{ ok: boolean; text: string } | null>(null);
  const topicCounts = useTopicCounts(saved);
  const areaIdx = useAreaIndex();
  const [areaMsg, setAreaMsg] = useState('');
  async function saveArea(areaId: string | null) {
    setAreaMsg('');
    const r = await fetch(`/api/manage/societies/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ area_id: areaId }) });
    if (!r.ok) { setAreaMsg((await r.json().catch(() => ({}))).error ?? 'Couldn’t save'); return; }
    load();
  }
  const [newLink, setNewLink] = useState<string | null>(null);
  const [newLinkText, setNewLinkText] = useState<{ text: string; subject: string } | null>(null);
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteDays, setInviteDays] = useState('30');
  const [copied, setCopied] = useState(false);
  const [rowError, setRowError] = useState('');
  // The form as last loaded from the server: reloads (after an Area pick, image upload,
  // member change…) only replace the form when it has no unsaved edits.
  const loadedForm = useRef('');

  const load = useCallback(async () => {
    const r = await fetch(`/api/manage/societies/${id}`);
    if (!r.ok) { setError('You don\'t moderate this Society.'); return; }
    const d: Detail = await r.json();
    setData(d);
    const fresh = { name: d.society.name, slug: d.society.subdomain ?? '', visibility: d.society.visibility, hero_text: d.society.hero_text ?? '', description: d.society.description ?? '', contact_email: d.society.contact_email ?? '', topics: d.society.topics ?? [] };
    const before = loadedForm.current;
    loadedForm.current = JSON.stringify(fresh);
    setForm(prev => (!before || JSON.stringify(prev) === before ? fresh : prev));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const unsaved = !!loadedForm.current && JSON.stringify(form) !== loadedForm.current;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  if (error) return <p className="text-sm text-rose-400">{error}</p>;
  if (!data) return <div className="h-40 rounded-2xl bg-slate-800/40 animate-pulse" />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setSaved(false); setSaveResult(null);
    const r = await fetch(`/api/manage/societies/${id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
    }).catch(() => null);
    setSaving(false);
    if (!r || !r.ok) {
      const msg = r ? (await r.json().catch(() => ({}))).error : null;
      setSaveResult({ ok: false, text: `Not saved: ${msg ?? 'something went wrong, please try again'}` });
      return;
    }
    const at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setSaveResult({ ok: true, text: `✓ Changes saved at ${at}` });
    loadedForm.current = JSON.stringify(form);
    setSaved(true); setTimeout(() => setSaved(false), 3000);
    load(); onChanged();
  }

  async function decide(requestId: string, action: 'approve' | 'reject') {
    await fetch(`/api/manage/societies/${id}/requests`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId, action }),
    });
    load(); onChanged();
  }

  async function member(userId: string, action: 'remove' | 'make_moderator' | 'cancel_offer' | 'remove_moderator' | 'make_owner') {
    if (action === 'remove' && !confirm('Remove this member from the Society?')) return;
    if (action === 'make_owner' && !confirm('Hand this Society to them? It will use their plan (and count towards their Societies), not yours.')) return;
    setRowError('');
    const r = await fetch(`/api/manage/societies/${id}/members`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, action }),
    });
    if (!r.ok) { setRowError((await r.json()).error ?? 'Could not update member'); return; }
    load(); onChanged();
  }

  async function createInvite(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch(`/api/manage/societies/${id}/invites`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: inviteLabel, expiresInDays: inviteDays.trim() === '' ? null : Number(inviteDays) }),
    });
    const d = await r.json();
    if (!r.ok) { setRowError(d.error ?? 'Could not create link'); return; }
    setNewLink(`${window.location.origin}${d.path}`);
    setNewLinkText(d.text ? { text: d.text, subject: d.subject } : null);
    setInviteLabel(''); setCopied(false);
    load();
  }

  async function revoke(inviteId: string) {
    if (!confirm('Revoke this invite link? People who already joined stay members.')) return;
    await fetch(`/api/manage/societies/${id}/invites`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inviteId }),
    });
    load();
  }

  const s = data.society;
  const moderatorCount = data.members.filter(m => m.is_moderator).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-100">{s.name}</h2>
        <div className="flex items-center gap-3 text-xs">
          <Link href={`/society/${s.subdomain || s.id}/about`} className="text-blue-400 hover:underline">View Society →</Link>
        </div>
      </div>
      {rowError && <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{rowError}</p>}
      {s.purge_after ? (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"><strong>Deletion requested.</strong> This Society is closed, and everything in it will be erased on {new Date(s.purge_after).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. To keep it, <a href="/contact" className="underline underline-offset-2 hover:text-rose-100">contact new.vote</a> before then and we’ll reinstate it.</p>
      ) : s.status === 'closed' && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">This Society is <strong>closed</strong>: it’s on no menu or list, and only its Society Admins can open it. Reopen it at the bottom of this page.</p>
      )}

      <AlertsSummaryCard societyId={id} />

      <SettingsGroup title="Basics" hint="Set these up first: who the Society is for, what it uses, and who's in it.">
        <SettingsFold id="details" title="Details" hint="Name, web address, who can see it, description, picture, topics and contact email">
        <form onSubmit={save} onChange={() => setSaveResult(r => (r?.ok ? null : r))}>
          <Card title="Details" right={saved ? <span className="text-xs text-emerald-400">✓ Saved</span> : null}>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Name</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} minLength={3} maxLength={120} className={inputCls} />
              </div>
              <WebAddressField value={form.slug} exceptId={id} onChange={v => setForm(f => ({ ...f, slug: v }))} onValidity={setSlugOk}
                note={form.slug !== (s.subdomain ?? '') ? 'Changing it stops links to the old address working; numbered links still work.' : undefined} />
              <div>
                <label className="block text-xs text-slate-400 mb-1">Who can see it</label>
                <VisibilityPicker value={form.visibility} onChange={v => setForm(f => ({ ...f, visibility: v }))} />
                {s.is_default && form.visibility !== 'public' && (
                  <p className="mt-1 text-xs text-amber-400">This is the site&apos;s default Society; making it private will stop it being the default.</p>
                )}
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Hero text</label>
                <input value={form.hero_text} onChange={e => setForm(f => ({ ...f, hero_text: e.target.value }))} maxLength={300} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Description <span className="text-slate-600">(shown on the About page: bold, headings, lists, links and references)</span></label>
                {/* Rich text; mounted once the Society has loaded, as the editor takes its starting text only once */}
                {data && <RichField key={id} society={Number(id)} label="Description" value={plainToHtml(form.description)}
                  onChange={html => setForm(f => ({ ...f, description: html }))} />}
              </div>
              {areaIdx?.adult && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Area <span className="text-slate-600">(optional: where the Society is based, if it&apos;s local. Only adults see it, and members must be 18 or over to join)</span></label>
                  {s.area ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200">📍 {s.area.label} <span className="text-xs text-slate-500">({LEVEL_LABEL[s.area.level] ?? s.area.level})</span></span>
                      <button type="button" onClick={() => saveArea(null)} className="text-xs text-slate-500 hover:text-slate-300">Clear</button>
                    </div>
                  ) : <PlaceSearch onPick={a => saveArea(a.id)} placeholder="Type a town, city, county or country…" />}
                  {areaMsg && <p className="mt-1 text-xs text-rose-400">{areaMsg}</p>}
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-400 mb-1">Topics <span className="text-slate-600">(up to 3: they help people find the Society)</span></label>
                <div className="flex flex-wrap gap-1.5">
                  {TOPIC_OPTIONS.map(t => {
                    const on = form.topics.includes(t.key);
                    const full = !on && form.topics.length >= 3;
                    return (
                      <button key={t.key} type="button" disabled={full} aria-pressed={on}
                        onClick={() => setForm(f => ({ ...f, topics: on ? f.topics.filter(x => x !== t.key) : [...f.topics, t.key] }))}
                        className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors disabled:opacity-40 ${on ? 'border-blue-500/60 bg-blue-500/15 font-semibold text-blue-200' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>
                        {on && '✓ '}{topicLabel(t.label, t.key, topicCounts)}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Contact email <span className="text-slate-600">(optional: blank uses the owner&apos;s account email. For messages from the About page, and from the new.vote team about reports or safety; never shown publicly)</span></label>
                <input value={form.contact_email} onChange={e => setForm(f => ({ ...f, contact_email: e.target.value }))} type="email" className={inputCls} placeholder={data.contact?.source === 'owner' ? `Using the owner’s email: ${data.contact.email}` : 'e.g. hello@yoursociety.org'} />
                {s.contact_email ? <ContactStatus societyId={id} verified={!!s.contact_email_verified_at} hasEmail />
                  : data.contact?.source === 'owner' ? <p className="mt-1 text-[11px] text-slate-400">Using the owner&apos;s account email{data.contact.verified ? ' (confirmed)' : ': not confirmed yet (the owner can confirm it in their profile)'}.</p>
                  : <p className="mt-1 text-[11px] text-amber-300">No contact: the owner has no account email, so add one here.</p>}
              </div>
              <SocietyImageField endpoint={`/api/manage/societies/${id}/image`} value={s.hero_image} onChange={() => load()} stockText={`${form.name} ${form.hero_text}`} />
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={saving || !slugOk}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 transition-colors ${saved ? 'bg-emerald-600' : 'bg-blue-600 hover:bg-blue-500'}`}>
                  {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save details'}
                </button>
                {unsaved && !saving && <span className="text-xs text-amber-300">Unsaved changes</span>}
                {saveResult && (
                  <span role="status" aria-live="polite"
                    className={`rounded-lg border px-3 py-1.5 text-xs ${saveResult.ok ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/30 bg-rose-500/10 text-rose-300'}`}>
                    {saveResult.text}
                  </span>
                )}
              </div>
            </div>
          </Card>
        </form>
        </SettingsFold>

        <SettingsFold id="features" title="Features" hint="Switch off the sections you don't use">
          <FeaturesCard key={s.id} societyId={s.id} initial={s.disabled_sections ?? []} />
        </SettingsFold>

        {(s.visibility === 'apply' || data.requests.length > 0) && (
          <SettingsFold id="requests" title="Requests to join" hint="People asking to join this Society" forceOpen={data.requests.length > 0}
            badge={data.requests.length > 0 ? <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-900">{data.requests.length}</span> : null}>
            <Card title={`Requests to join (${data.requests.length})`}>
              {data.requests.length === 0 ? (
                <p className="text-xs text-slate-500">No pending requests.</p>
              ) : (
                <ul className="space-y-3">
                  {data.requests.map(r => (
                    <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/60 pb-3 last:border-0 last:pb-0">
                      <div className="min-w-0">
                        <p className="text-sm text-slate-200">{r.user_full_name || `@${r.user_handle ?? 'unknown'}`} {r.under18 && <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-semibold text-amber-300">Under 18</span>} <span className="text-xs text-slate-500">· {fmt(r.created_at)}</span></p>
                        {r.message && <p className="text-xs text-slate-400 mt-1 whitespace-pre-line">{r.message}</p>}
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => decide(r.id, 'approve')} className="rounded-lg bg-emerald-600/80 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500">Approve</button>
                        <button onClick={() => decide(r.id, 'reject')} className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-400 hover:text-slate-200">Decline</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </SettingsFold>
        )}

        <SettingsFold id="invitations" title="Invitations" hint="Your invitation message, and personal invitations">
          <InvitationsCard key={`inv-${s.id}`} societyId={s.id} initialMessage={s.invite_message ?? ''} />
        </SettingsFold>

        <SettingsFold id="invite-links" title="Invite links" hint={`Links anyone can use to join · ${data.invites.filter(i => !i.revoked_at && !(i.expires_at && new Date(i.expires_at) < new Date())).length} active`}>
        <Card title="Invite links">
          <form onSubmit={createInvite} className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[12rem]">
              <label className="block text-xs text-slate-400 mb-1">Who is it for? <span className="text-slate-600">(optional)</span></label>
              <input value={inviteLabel} onChange={e => setInviteLabel(e.target.value)} maxLength={120} className={inputCls} placeholder="e.g. Board members" />
            </div>
            <div className="w-28">
              <label className="block text-xs text-slate-400 mb-1">Expires (days)</label>
              <input value={inviteDays} onChange={e => setInviteDays(e.target.value)} inputMode="numeric" className={inputCls} placeholder="never" />
            </div>
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">Create link</button>
          </form>
          {newLink && newLinkText && (
            <ShareInvitation link={newLink} text={newLinkText.text} subject={newLinkText.subject}
              note="Copy or email it now: the link can’t be shown again. Anyone who opens it and creates a username (or logs in) joins the Society." />
          )}
          {newLink && !newLinkText && (
            <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <p className="text-xs text-emerald-300 mb-1">Copy this link now: it can&apos;t be shown again. Anyone who opens it and logs in joins the Society.</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded bg-slate-900 px-2 py-1 text-xs text-slate-200">{newLink}</code>
                <button onClick={() => { navigator.clipboard.writeText(newLink); setCopied(true); }}
                  className="rounded-lg border border-slate-600 px-3 py-1 text-xs text-slate-200 hover:border-slate-400">{copied ? 'Copied' : 'Copy'}</button>
              </div>
            </div>
          )}
          {data.invites.length > 0 && (
            <ul className="mt-4 space-y-2">
              {data.invites.map(i => {
                const expired = i.expires_at && new Date(i.expires_at) < new Date();
                const status = i.revoked_at ? 'Revoked' : expired ? 'Expired' : 'Active';
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="text-slate-300">{i.label || 'Invite link'}</span>
                    <span className={status === 'Active' ? 'text-emerald-400' : 'text-slate-500'}>{status}</span>
                    <span className="text-slate-500">
                      created {fmt(i.created_at)}{i.expires_at ? ` · expires ${fmt(i.expires_at)}` : ' · no expiry'} · used {i.use_count}×
                    </span>
                    {status === 'Active' && (
                      <button onClick={() => revoke(i.id)} className="ml-auto text-rose-400 hover:text-rose-300">Revoke</button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        </SettingsFold>

        <SettingsFold id="members" title={`Members (${data.members.length})`} hint="Who's in, Society Admin offers, and removing members">
        <Card title={`Members (${data.members.length})`}>
          <ul className="divide-y divide-slate-800/60">
            {data.members.map(m => (
              <li key={m.user_id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="text-sm text-slate-200">@{m.user_handle ?? 'unknown'}</span>
                {m.user_full_name && <span className="text-xs text-slate-400">{m.user_full_name}</span>}
                {m.is_moderator && <span className="rounded border border-blue-500/40 bg-blue-500/10 px-1.5 text-[10px] font-semibold text-blue-300">Society Admin</span>}
                {m.admin_offered && <span className="rounded border border-slate-600 px-1.5 text-[10px] font-semibold text-slate-400">Asked to be Society Admin</span>}
                {m.under18 && <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-semibold text-amber-300">Under 18</span>}
                {s.area && m.confirmed_adult && <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 text-[10px] font-semibold text-emerald-300" title="Age confirmed by a check">Confirmed 18+</span>}
                {m.user_id === data.owner && <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 text-[10px] font-semibold text-emerald-300">Owner: uses their plan</span>}
                {m.user_id === data.me && <span className="text-[10px] text-slate-500">(you)</span>}
                <span className="text-[11px] text-slate-500" title="When and how they joined">joined {fmt(m.joined_at)} · {joinedViaLabel(m.joined_via, m.invite_label)}</span>
                <span className="ml-auto flex gap-3 text-xs">
                  {m.is_moderator && m.user_id !== data.owner && data.owner === data.me && (
                    <button onClick={() => member(m.user_id, 'make_owner')} className="text-emerald-400 hover:text-emerald-300">Make owner</button>
                  )}
                  {m.is_moderator ? (
                    moderatorCount > 1 && m.user_id !== data.owner && <button onClick={() => member(m.user_id, 'remove_moderator')} className="text-slate-400 hover:text-slate-200">Remove Society Admin</button>
                  ) : m.admin_offered ? (
                    <button onClick={() => member(m.user_id, 'cancel_offer')} className="text-slate-400 hover:text-slate-200">Withdraw Admin offer</button>
                  ) : (
                    <button onClick={() => member(m.user_id, 'make_moderator')} className="text-blue-400 hover:text-blue-300">Ask to be Society Admin</button>
                  )}
                  {!(m.is_moderator && moderatorCount === 1) && (
                    <button onClick={() => member(m.user_id, 'remove')} className="text-rose-400 hover:text-rose-300">Remove</button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        </SettingsFold>

        <SettingsFold id="admins" title={`Society Admins (${data.members.filter(m => m.is_moderator).length})`} hint="Who runs the Society, and handing it to someone else">
          <AdminsCard members={data.members} owner={data.owner} me={data.me} act={member} />
        </SettingsFold>

        <SettingsFold id="plan" title="Plan" hint="This Society's plan and its limits">
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-200">Plan</h2>
            {data.owner === data.me && <Link href="/dashboard/billing" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">Upgrade or change plan</Link>}
          </div>
          <PlanCard societyId={s.id} />
        </div>
        </SettingsFold>
      </SettingsGroup>

      <SettingsGroup title="Enhanced" hint="Optional: use what helps your Society.">
        <SettingsFold id="messages" title="Messages" hint="Conversations between members and the Society Admins">
          <AdminMessagesCard key={`msg-${s.id}`} societyId={s.id} />
        </SettingsFold>

        <SettingsFold id="extensions" title="Extensions" hint="Optional add-ons, such as the Library">
          <ExtensionsCard key={`ext-${s.id}`} societyId={s.id} />
        </SettingsFold>

        <SettingsFold id="news" title="News" hint="News for your Society, gathered automatically">
          <NewsCard key={`news-${s.id}`} societyId={s.id} switchedOff={(s.disabled_sections ?? []).includes('news')} />
        </SettingsFold>

        <SettingsFold id="ai" title="AI" hint="What AI does in this Society, and this month's use">
          <SocietyAiCard societyId={s.id} />
        </SettingsFold>

        <SettingsFold id="linked" title="Linked Societies" hint="Share documents and events with other Societies">
          <LinkedSocietiesCard key={`links-${s.id}`} societyId={s.id} />
        </SettingsFold>
      </SettingsGroup>

      <SettingsGroup title="Advanced" hint="Rarely needed.">
        <SettingsFold id="privacy" title="Privacy" hint="Sealed content, calendar feeds, and Sys Admin emergency access">
          <AccessLogCard key={`privacy-${s.id}`} societyId={s.id} visibility={s.visibility} allowSealed={!!s.allow_sealed} allowCalendarFeeds={!!s.allow_calendar_feeds} />
        </SettingsFold>

        <SettingsFold id="age" title="Age concerns" hint="Raise a concern that a member may be under age">
          <AgeConcernsCard societyId={s.id} members={data.members.filter(m => m.user_id !== data.me).map(m => ({ user_id: m.user_id, label: m.user_full_name ? `${m.user_full_name} (@${m.user_handle})` : `@${m.user_handle ?? 'unknown'}` }))} />
        </SettingsFold>

        <SettingsFold id="lifecycle" title="Export, close or delete" hint="Download everything, close the Society, or delete it" danger forceOpen={s.status === 'closed' || !!s.purge_after}>
        <LifecycleCard id={s.id} name={s.name} status={s.status ?? 'active'} purgeAfter={s.purge_after ?? null} onChanged={() => { load(); onChanged(); }}
          blocked={s.is_default ? 'This is the site’s default Society, so it can’t be closed or deleted.' : s.is_demo ? 'This is the demo Society, so it can’t be closed or deleted. Ask a Sys Admin to choose another demo first.' : null} />
        </SettingsFold>
      </SettingsGroup>
    </div>
  );
}

// Whether the contact email is confirmed, and sending the link again
function ContactStatus({ societyId, verified, hasEmail }: { societyId: number; verified: boolean; hasEmail: boolean }) {
  const [msg, setMsg] = useState('');
  if (!hasEmail) return null;
  if (verified) return <p className="mt-1 text-[11px] text-emerald-400">✓ Confirmed</p>;
  async function resend() {
    setMsg('');
    const r = await fetch(`/api/manage/societies/${societyId}/verify-contact`, { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? 'Sent: check that inbox (and its spam folder).' : d.error ?? 'Couldn’t send');
  }
  return (
    <p className="mt-1 text-[11px] text-amber-300">
      Not confirmed yet: we emailed a link to this address. <button type="button" onClick={resend} className="text-blue-400 underline hover:text-blue-300">Send it again</button>
      {msg && <span className="ml-2 text-slate-400">{msg}</span>}
    </p>
  );
}

// Who runs the Society: add a joint Society Admin, remove one, or hand the Society to another
type AdminMember = Detail['members'][number];
function AdminsCard({ members, owner, me, act }: {
  members: AdminMember[]; owner: string | null; me: string;
  act: (userId: string, action: 'make_moderator' | 'cancel_offer' | 'remove_moderator' | 'make_owner') => Promise<void>;
}) {
  const [add, setAdd] = useState('');
  const [heir, setHeir] = useState('');
  const name = (m: AdminMember) => m.user_full_name ? `${m.user_full_name} (@${m.user_handle})` : `@${m.user_handle ?? 'unknown'}`;
  const admins = members.filter(m => m.is_moderator).sort((x, y) => (y.user_id === owner ? 1 : 0) - (x.user_id === owner ? 1 : 0));
  const offered = members.filter(m => !m.is_moderator && m.admin_offered);
  const others = members.filter(m => !m.is_moderator && !m.admin_offered).sort((x, y) => name(x).localeCompare(name(y)));
  const heirs = admins.filter(m => m.user_id !== owner);
  const iOwn = owner === me;
  const btn = 'rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-40';
  return (
    <Card title={`Society Admins (${admins.length})`}>
      <p className="mb-3 text-xs text-slate-400">Society Admins run the Society together: members, settings, reports and alerts. The owner is the Society Admin whose plan covers it.</p>
      <ul className="divide-y divide-slate-800/60">
        {admins.map(m => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="text-sm text-slate-200">{name(m)}</span>
            {m.user_id === owner && <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 text-[10px] font-semibold text-emerald-300">Owner</span>}
            {m.user_id === me && <span className="text-[10px] text-slate-500">(you)</span>}
            {admins.length > 1 && m.user_id !== owner && (
              <button onClick={() => { if (confirm(m.user_id === me ? 'Stop being a Society Admin here? You’ll stay a member.' : `Remove ${name(m)} as a Society Admin? They’ll stay a member.`)) void act(m.user_id, 'remove_moderator'); }}
                className="ml-auto text-xs text-slate-400 hover:text-slate-200">{m.user_id === me ? 'Step down' : 'Remove Society Admin'}</button>
            )}
          </li>
        ))}
        {offered.map(m => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-2 py-2">
            <span className="text-sm text-slate-400">{name(m)}</span>
            <span className="rounded border border-slate-600 px-1.5 text-[10px] font-semibold text-slate-400">Asked: waiting for them to accept</span>
            <button onClick={() => void act(m.user_id, 'cancel_offer')} className="ml-auto text-xs text-slate-400 hover:text-slate-200">Withdraw</button>
          </li>
        ))}
      </ul>
      {!owner && <p className="mt-2 text-[11px] text-slate-500">This Society has no owner set. A Sys Admin can set one.</p>}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">Ask someone to be a joint Society Admin</label>
          {others.length ? (
            <div className="flex gap-2">
              <select value={add} onChange={e => setAdd(e.target.value)} className={inputCls}>
                <option value="">Choose a member…</option>
                {others.map(m => <option key={m.user_id} value={m.user_id}>{name(m)}{m.under18 ? ' (under 18)' : ''}</option>)}
              </select>
              <button disabled={!add} onClick={async () => {
                const m = others.find(o => o.user_id === add);
                if (m && confirm(`Ask ${name(m)} to be a Society Admin? They become one when they accept and agree the Society Admin obligations.`)) { await act(add, 'make_moderator'); setAdd(''); }
              }} className={`${btn} bg-blue-600 hover:bg-blue-500`}>Ask</button>
            </div>
          ) : <p className="text-xs text-slate-500">Everyone here is already a Society Admin, or has been asked. Invite people to join first.</p>}
        </div>
        {iOwn && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">Hand over ownership</label>
            {heirs.length ? (
              <div className="flex gap-2">
                <select value={heir} onChange={e => setHeir(e.target.value)} className={inputCls}>
                  <option value="">Choose a Society Admin…</option>
                  {heirs.map(m => <option key={m.user_id} value={m.user_id}>{name(m)}</option>)}
                </select>
                <button disabled={!heir} onClick={async () => { await act(heir, 'make_owner'); setHeir(''); }}
                  className={`${btn} bg-emerald-600 hover:bg-emerald-500`}>Hand over</button>
              </div>
            ) : <p className="text-xs text-slate-500">Add a joint Society Admin first: you can only hand the Society to another Society Admin.</p>}
            <p className="mt-1 text-[11px] text-slate-500">You stay a Society Admin. The Society moves to their plan.</p>
          </div>
        )}
      </div>
    </Card>
  );
}
