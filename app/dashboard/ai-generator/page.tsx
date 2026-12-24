'use client';

import UpgradeInvite, { isPlanBlock, type PlanBlock } from '@/components/UpgradeInvite';

import { useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import DocumentPicker, { type PickedDoc } from '@/components/ai/DocumentPicker';
import StatementGraphPicker, { type GraphData } from '@/components/ai/StatementGraphPicker';

type Debate = { id: string; stat_title: string; stat_status: string };
type Statement = { id: string; stat_type: string; stat_title: string; stat_direction: string | null };

type ArgItem = {
  claim?: string; claim_desc?: string; claim_id?: string | null;
  evidence?: string; evidence_desc?: string; evidence_id?: string | null;
  warrant?: string; warrant_desc?: string; warrant_id?: string | null;
  rebuts?: string;
  strength?: number; strength_label?: string;
  source?: string;   // which source material it draws on: S1, S2… or AI
  family?: string;   // shared by versions of the same argument across sets
};

type SourceInfo = { label: string; name: string; truncated?: boolean };
type ArgResults = { for: ArgItem[]; against: ArgItem[]; rebuttals: ArgItem[]; sources?: SourceInfo[]; only_sources?: boolean; partial?: boolean;
  compared?: boolean | 'failed' };   // compared with the earlier sets (true), or that failed
type QuotaInfo = { quota: number; used: number; remaining: number };
type Session = { id: string; created_at: string; results: ArgResults };
type AiInfo = { mode: 'platform' | 'own' | 'off'; estimate: number; compare: number; sourcesMax: number; left: number | null; limit: number | null; shared: number; exempt: boolean };

type GroupKey = 'for' | 'against' | 'rebuttal';
type ResKey = 'for' | 'against' | 'rebuttals';
const RES: Record<GroupKey, ResKey> = { for: 'for', against: 'against', rebuttal: 'rebuttals' };
const GROUP_KEYS: GroupKey[] = ['for', 'against', 'rebuttal'];
// One argument in one set
type Version = { sid: string; at: string; g: GroupKey; i: number; item: ArgItem };
// Must match lib/argueHistory familyOf: sets from before families existed have one per argument
const familyOf = (sid: string, g: GroupKey, i: number, item: ArgItem) => item.family ?? `${sid}:${RES[g]}:${i}`;
// Selection keys name the set too: "<set id>|for-0-claim"
const PARTS = ['claim', 'evidence', 'warrant'] as const;
const keysOf = (v: Version) => PARTS.filter(p => v.item[p]).map(p => `${v.sid}|${v.g}-${v.i}-${p}`);
const when = (at: string) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const usd = (n: number) => n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`;

function StrengthBar({ strength }: { strength?: number }) {
  if (!strength) return null;
  const pct = (strength / 10) * 100;
  const colour = strength >= 7 ? 'bg-emerald-500' : strength >= 4 ? 'bg-amber-500' : 'bg-rose-500';
  return (
    <div className="flex items-center gap-2 mt-1">
      <div className="flex-1 h-1.5 rounded-full bg-slate-700">
        <div className={`h-full rounded-full ${colour}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[10px] text-slate-500 w-16 text-right">{strength}/10 · {strength >= 7 ? 'Strong' : strength >= 4 ? 'Moderate' : 'Weak'}</span>
    </div>
  );
}

function ArgCard({
  sid, item, groupKey, index, selected, onToggle, alreadyAdded, sources, title, badges, footer,
}: {
  sid: string;
  sources?: SourceInfo[];
  item: ArgItem;
  groupKey: GroupKey;
  index: number;
  selected: Set<string>;
  onToggle: (key: string) => void;
  alreadyAdded: (key: string) => boolean;
  title?: string;
  badges?: ReactNode;
  footer?: ReactNode;
}) {
  const claimKey   = `${sid}|${groupKey}-${index}-claim`;
  const evidenceKey = `${sid}|${groupKey}-${index}-evidence`;
  const warrantKey  = `${sid}|${groupKey}-${index}-warrant`;

  const accent = groupKey === 'for' ? 'border-emerald-800/40 bg-emerald-500/5' :
                 groupKey === 'against' ? 'border-rose-800/40 bg-rose-500/5' :
                 'border-blue-800/40 bg-blue-500/5';
  const dot = groupKey === 'for' ? 'bg-emerald-500' : groupKey === 'against' ? 'bg-rose-500' : 'bg-blue-500';

  function Row({ label, text, desc, k }: { label: string; text?: string; desc?: string; k: string }) {
    if (!text) return null;
    const done = alreadyAdded(k);
    return (
      <label className={`flex items-start gap-3 py-2 px-3 rounded-lg cursor-pointer transition-colors ${
        done ? 'opacity-40 cursor-not-allowed' : selected.has(k) ? 'bg-slate-700/40' : 'hover:bg-slate-700/20'
      }`}>
        <input
          type="checkbox"
          disabled={done}
          checked={selected.has(k) || done}
          onChange={() => !done && onToggle(k)}
          className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-800 accent-blue-500 flex-shrink-0"
        />
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1.5">{label}</span>
          {done && <span className="text-[10px] text-emerald-500 font-medium">Added ✓</span>}
          <p className="text-sm text-slate-200 leading-snug mt-0.5">{text}</p>
          {desc && <p className="text-xs text-slate-500 leading-relaxed mt-1">{desc}</p>}
        </div>
      </label>
    );
  }

  return (
    <div className={`rounded-xl border ${accent} overflow-hidden`}>
      <div className="px-4 py-3 border-b border-slate-800/60">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`h-2 w-2 rounded-full flex-shrink-0 ${dot}`} />
          <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            {title ?? (groupKey === 'for' ? `For · Argument ${index + 1}` :
             groupKey === 'against' ? `Against · Argument ${index + 1}` :
             `Rebuttal ${index + 1}${item.rebuts ? ` (rebuts ${item.rebuts})` : ''}`)}
          </span>
          {badges}
          {item.strength !== undefined && <StrengthBar strength={item.strength} />}
          {item.source && sources?.length ? (
            <span className="ml-auto flex-shrink-0 rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400"
              title={item.source.split(/[,\s]+/).filter(Boolean).map(l => l === 'AI' ? 'AI: from the AI’s own knowledge' : `${l}: ${sources.find(x => x.label === l)?.name ?? l}`).join('\n')}>
              {item.source}
            </span>
          ) : null}
        </div>
      </div>
      <div className="divide-y divide-slate-800/40">
        <Row label="Claim"    text={item.claim}    desc={item.claim_desc}    k={claimKey} />
        <Row label="Evidence" text={item.evidence} desc={item.evidence_desc} k={evidenceKey} />
        <Row label="Warrant"  text={item.warrant}  desc={item.warrant_desc}  k={warrantKey} />
      </div>
      {footer}
    </div>
  );
}

// What a generation costs, and the AI credit left to pay for it
function CostLine({ ai, regenerate, hasSources }: { ai: AiInfo; regenerate: boolean; hasSources: boolean }) {
  if (ai.mode === 'off') return <p className="text-xs text-amber-400 mt-3">AI is switched off for this Society.</p>;
  const each = ai.estimate + (regenerate ? ai.compare : 0);
  const short = ai.left != null && ai.left < each;
  return (
    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2 text-xs text-slate-400 space-y-1">
      <p>
        <span className="text-slate-300">Cost:</span> about {usd(each)} of AI {regenerate ? 'to regenerate' : 'to generate'} a set
        {regenerate && ai.compare >= 0.005 ? ` (including ${usd(ai.compare)} to compare it with earlier sets)` : regenerate ? ' (including comparing it with earlier sets)' : ''}
        {hasSources ? `, plus up to ${usd(ai.sourcesMax)} for your source material` : ''}.
        {ai.mode === 'own' && ' Charged to this Society’s own AI account.'}
      </p>
      <p>
        <span className="text-slate-300">AI credit:</span>{' '}
        {ai.left == null
          ? (ai.exempt ? 'not limited for you (Sys Admin).' : ai.mode === 'own' ? 'no monthly budget is set for this Society’s own AI account.' : 'this Society’s plan sets no monthly AI limit.')
          : <>
              {usd(ai.left)} of {usd(ai.limit ?? 0)} left this month{ai.mode === 'own' ? ' in this Society’s AI budget' : ai.shared > 1 ? `, shared by ${ai.shared} Societies` : ' for this Society'}
              {each > 0 && !short ? `: enough for about ${Math.floor(ai.left / each)} more` : ''}.
            </>}
      </p>
      {short && <p className="text-amber-400">There may not be enough AI credit left for another set this month.</p>}
    </div>
  );
}

export default function AiGeneratorPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.push('/login?next=/dashboard/ai-generator');
    if (!loading && user && user.tier !== 'moderator') router.push('/scotparl');
  }, [loading, user, router]);

  const [debates,     setDebates]     = useState<Debate[]>([]);
  const [debateId,    setDebateId]    = useState('');
  const [statements,  setStatements]  = useState<Statement[]>([]);
  const [stmtId,      setStmtId]      = useState('');
  const [graph,       setGraph]       = useState<GraphData | null>(null);   // the debate's map, for choosing on it
  const [mapOpen,     setMapOpen]     = useState(false);

  const [quota,       setQuota]       = useState<QuotaInfo | null>(null);
  // Every set generated for this statement, newest first, and the one on screen
  const [history,     setHistory]     = useState<Session[]>([]);
  const [viewId,      setViewId]      = useState<string | null>(null);
  const session = history.find(h => h.id === viewId) ?? history[0] ?? null;
  const [ai,          setAi]          = useState<AiInfo | null>(null);
  const [openFamilies, setOpenFamilies] = useState<Set<string>>(new Set());   // "all versions" shown
  const [showEarlier, setShowEarlier] = useState(false);
  const [generating,  setGenerating]  = useState(false);
  const [genError,    setGenError]    = useState('');
  const [upgrade, setUpgrade] = useState<PlanBlock | null>(null);
  // Optional source material for the AI to analyse
  const [srcUrls,  setSrcUrls]  = useState<string[]>(['']);
  const [srcFiles, setSrcFiles] = useState<File[]>([]);
  const [srcText,  setSrcText]  = useState('');
  const [srcOnly,  setSrcOnly]  = useState(false);
  const [srcDocs,  setSrcDocs]  = useState<PickedDoc[]>([]);
  const [debateSociety, setDebateSociety] = useState<number | null>(null);   // the debate's Society, for its Documents
  const hasSources = srcUrls.some(u => u.trim()) || srcFiles.length > 0 || srcText.trim().length > 0 || srcDocs.length > 0;   // the Society's plan doesn't include this AI feature

  const [selected,    setSelected]    = useState<Set<string>>(new Set());
  const [adding,      setAdding]      = useState(false);
  const [addError,    setAddError]    = useState('');
  const [addSuccess,  setAddSuccess]  = useState('');

  // Load debates
  useEffect(() => {
    fetch('/api/debates')
      .then(r => r.ok ? r.json() : [])
      .then((list: Debate[]) => {
        setDebates(list);
        // Arriving from a newly created debate (?debate=<id>): start with it chosen
        const wanted = new URLSearchParams(window.location.search).get('debate');
        if (wanted && list.some(d => d.id === wanted)) setDebateId(wanted);
      })
      .catch(() => {});
  }, []);

  // Load statements when debate changes
  useEffect(() => {
    if (!debateId) { setStatements([]); setStmtId(''); setHistory([]); setQuota(null); setGraph(null); return; }
    fetch(`/api/chamber/${debateId}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!d) return;
        const all: Statement[] = [
          { id: d.resolution.id, stat_type: 'resolution', stat_title: d.resolution.stat_title, stat_direction: null },
          ...d.statements.filter((s: Statement) => !s.stat_title?.startsWith('[')),
        ];
        setStatements(all);
        setGraph({ resolution: d.resolution, statements: d.statements ?? [], relationships: d.relationships ?? [] });
        setDebateSociety(d.resolution.customer_id ?? null);
        setSrcDocs([]);
        setStmtId(d.resolution.id); // default to resolution
      })
      .catch(() => {});
  }, [debateId]);

  // Load existing session + quota when statement changes
  // Generations run in the background on the server: while one is running for this statement,
  // check back every few seconds. Leaving the page loses nothing: the results are saved.
  const [running, setRunning] = useState<string | null>(null);   // when the running one started
  const stmtRef = useRef('');
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shownRef = useRef<string | null>(null);                  // the session id on screen
  const pollAgain = useRef<(id: string) => void>(() => {});
  const loadSession = useCallback(async (id: string): Promise<boolean> => {
    if (pollRef.current) { clearTimeout(pollRef.current); pollRef.current = null; }
    if (!id) { setHistory([]); setQuota(null); setRunning(null); return false; }
    try {
      const r = await fetch(`/api/statements/${id}/argue`);
      if (!r.ok || stmtRef.current !== id) return false;
      const d = await r.json();
      setQuota({ quota: d.quota, used: d.used, remaining: d.remaining });
      setAi(d.ai ?? null);
      if (d.session) {
        // A new set: show it (the earlier ones stay in the history)
        if (shownRef.current !== d.session.id) {
          shownRef.current = d.session.id;
          setHistory(d.history?.length ? d.history : [d.session]); setViewId(d.session.id);
          setSelected(new Set()); setOpenFamilies(new Set());
        }
      } else { shownRef.current = null; setHistory([]); }
      setRunning(d.running ? d.running.started_at : null);
      if (d.running) {
        setGenError('');
        pollRef.current = setTimeout(() => pollAgain.current(id), 3000);
        return true;
      }
      if (d.failure) { if (isPlanBlock(d.failure)) setUpgrade(d.failure); else setGenError(d.failure.error ?? 'Generation failed'); }
      return false;
    } catch { return false; }
  }, []);

  useEffect(() => { pollAgain.current = id => { void loadSession(id); }; }, [loadSession]);
  useEffect(() => {
    stmtRef.current = stmtId;
    return () => { if (pollRef.current) { clearTimeout(pollRef.current); pollRef.current = null; } };
  }, [stmtId]);
  useEffect(() => { loadSession(stmtId); }, [stmtId, loadSession]);

  async function generate() {
    if (!stmtId) return;
    setGenerating(true); setGenError(''); setAddError(''); setAddSuccess(''); setUpgrade(null);
    try {
      let body: FormData | undefined;
      if (hasSources) {
        body = new FormData();
        body.set('mode', srcOnly ? 'only' : 'mixed');
        for (const u of srcUrls) if (u.trim()) body.append('urls', u.trim());
        for (const f of srcFiles) body.append('files', f);
        for (const d of srcDocs) body.append('docs', d.id);
        if (srcText.trim()) body.set('text', srcText.trim());
      }
      const r = await fetch(`/api/statements/${stmtId}/argue`, { method: 'POST', body });
      const d = await r.json().catch(() => null);
      // Started (or one already running): follow it until the results are saved
      if (r.status === 202 || (r.status === 409 && d?.running)) { await loadSession(stmtId); return; }
      if (!d) throw new Error('no reply');
      if (!r.ok) { if (isPlanBlock(d)) setUpgrade(d); else setGenError(d.error ?? 'Generation failed'); return; }
      await loadSession(stmtId);
    } catch {
      // The connection dropped: the generation may still have started, so look before saying so
      setGenError('The connection dropped. Checking whether the generation started…');
      const started = await new Promise<boolean>(res => setTimeout(() => { void loadSession(stmtId).then(res); }, 3000));
      if (!started) setGenError(e => e.startsWith('The connection dropped') ? 'The connection dropped before the generation started. Please try again.' : e);
    } finally {
      setGenerating(false);
    }
  }

  function toggleKey(k: string) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(k) ? next.delete(k) : next.add(k);
      return next;
    });
  }

  // Every version of every argument, by family, newest first
  const families = useMemo(() => {
    const m = new Map<string, Version[]>();
    for (const h of history) for (const g of GROUP_KEYS) (h.results[RES[g]] ?? []).forEach((item, i) => {
      const f = familyOf(h.id, g, i, item);
      m.set(f, [...(m.get(f) ?? []), { sid: h.id, at: h.created_at, g, i, item }]);
    });
    return m;
  }, [history]);

  // New in a set: compared with the earlier sets and matching none of them
  const isNew = (h: Session, g: GroupKey, i: number, item: ArgItem) =>
    h.results.compared === true && !(families.get(familyOf(h.id, g, i, item)) ?? []).some(v => v.at < h.created_at);
  const newCount = (h: Session) => GROUP_KEYS.reduce((n, g) => n + (h.results[RES[g]] ?? []).filter((it, i) => isNew(h, g, i, it)).length, 0);

  function alreadyAdded(k: string): boolean {
    const [sid, rest] = k.split('|');
    const h = history.find(x => x.id === sid);
    if (!h || !rest) return false;
    const [group, idx, part] = rest.split('-') as [GroupKey, string, string];
    return !!(h.results[RES[group]]?.[parseInt(idx)] as Record<string, unknown> | undefined)?.[`${part}_id`];
  }

  // Pick one version of an argument: select its parts, and none of the other versions'
  function chooseVersion(family: string, v: Version) {
    const others = (families.get(family) ?? []).flatMap(keysOf);
    setSelected(prev => {
      const next = new Set([...prev].filter(k => !others.includes(k)));
      for (const k of keysOf(v)) if (!alreadyAdded(k)) next.add(k);
      return next;
    });
  }

  function selectAll() {
    if (!session) return;
    const keys: string[] = [];
    GROUP_KEYS.forEach(g => (session.results[RES[g]] ?? []).forEach((item, i) => {
      for (const k of keysOf({ sid: session.id, at: session.created_at, g, i, item })) if (!alreadyAdded(k)) keys.push(k);
    }));
    setSelected(new Set(keys));
  }

  async function addSelected() {
    if (!stmtId || selected.size === 0) return;
    setAdding(true); setAddError(''); setAddSuccess('');
    // Grouped by the set each part came from
    const bySet = new Map<string, string[]>();
    for (const k of selected) { const [sid, rest] = k.split('|'); if (rest) bySet.set(sid, [...(bySet.get(sid) ?? []), rest]); }
    let added = 0;
    const notices: string[] = [];
    try {
      for (const [sid, items] of bySet) {
        const r = await fetch(`/api/statements/${stmtId}/argue/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: sid, items }),
        });
        const d = await r.json();
        if (!r.ok) { setAddError(d.error ?? 'Failed to add'); break; }
        setHistory(hs => hs.map(h => h.id === sid ? { ...h, results: { ...h.results, ...d.results } } : h));
        setSelected(prev => new Set([...prev].filter(k => !k.startsWith(`${sid}|`))));
        added += items.length;
        if (d.notice) notices.push(String(d.notice));
      }
      if (added) setAddSuccess(`Added ${added} item${added !== 1 ? 's' : ''} to the debate.${notices.length ? ` ${notices.join(' ')}` : ''}`);
    } catch {
      setAddError('Network error. Please try again.');
    } finally {
      setAdding(false);
    }
  }

  if (loading || !user) return null;

  const results = session?.results;
  const allGroups: { key: 'for' | 'against' | 'rebuttal'; label: string; items: ArgItem[] }[] = results ? [
    { key: 'for',      label: 'For',      items: results.for },
    { key: 'against',  label: 'Against',  items: results.against },
    { key: 'rebuttal', label: 'Rebuttals', items: results.rebuttals },
  ] : [];

  const anySelected = selected.size > 0;

  // Arguments in other sets with no version in this one: the latest version of each
  const earlier: Version[] = !session ? [] : [...families.values()]
    .filter(vs => !vs.some(v => v.sid === session.id))
    .map(vs => vs[0]);

  // A card for one argument in a set, with whether it's new and its other versions
  function card(h: Session, g: GroupKey, i: number, item: ArgItem, fromEarlier = false) {
    const fam = familyOf(h.id, g, i, item);
    const versions = families.get(fam) ?? [];
    const others = versions.filter(v => !(v.sid === h.id && v.g === g && v.i === i));
    const seenBefore = versions.some(v => v.at < h.created_at);
    const inDebate = others.some(v => v.item.claim_id);
    const open = openFamilies.has(fam);
    const me: Version = { sid: h.id, at: h.created_at, g, i, item };
    const label = g === 'for' ? 'For' : g === 'against' ? 'Against' : 'Rebuttal';
    const pill = 'flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold';
    return (
      <ArgCard key={`${h.id}|${g}-${i}`} sid={h.id} item={item} groupKey={g} index={i}
        selected={selected} onToggle={toggleKey} alreadyAdded={alreadyAdded} sources={h.results.sources}
        title={fromEarlier ? `${label} · from ${when(h.created_at)}` : undefined}
        badges={<>
          {!fromEarlier && isNew(h, g, i, item) && <span className={`${pill} bg-emerald-500/15 text-emerald-300`}>New</span>}
          {!fromEarlier && seenBefore && <span className={`${pill} bg-slate-700/60 text-slate-300`}>Seen before</span>}
          {inDebate && <span className={`${pill} bg-blue-500/15 text-blue-300`} title="Another version of this argument has been added to the debate">A version is in the debate</span>}
        </>}
        footer={others.length > 0 ? (
          <div className="border-t border-slate-800/60 px-4 py-2">
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" aria-expanded={open}
                onClick={() => setOpenFamilies(prev => { const n = new Set(prev); if (n.has(fam)) n.delete(fam); else n.add(fam); return n; })}
                className="text-xs text-blue-400 hover:text-blue-300">
                {open ? 'Hide other versions' : `All versions (${versions.length})`}
              </button>
              {open && <button type="button" onClick={() => chooseVersion(fam, me)} className="text-xs text-slate-400 hover:text-slate-200">Choose this version</button>}
            </div>
            {open && (
              <div className="mt-2 space-y-2 pb-1">
                {others.map(v => {
                  const vh = history.find(x => x.id === v.sid)!;
                  return (
                    <ArgCard key={`${v.sid}|${v.g}-${v.i}`} sid={v.sid} item={v.item} groupKey={v.g} index={v.i}
                      selected={selected} onToggle={toggleKey} alreadyAdded={alreadyAdded} sources={vh.results.sources}
                      title={`Version from ${when(v.at)}${v.sid === history[0].id ? ' (latest set)' : ''}`}
                      footer={
                        <div className="border-t border-slate-800/60 px-4 py-2">
                          <button type="button" onClick={() => chooseVersion(fam, v)} className="text-xs text-blue-400 hover:text-blue-300">Choose this version</button>
                        </div>
                      } />
                  );
                })}
              </div>
            )}
          </div>
        ) : undefined} />
    );
  }
  const currentStmt = statements.find(s => s.id === stmtId);

  return (
    <div className="px-6 py-8 max-w-4xl mx-auto">

      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
          <Link href="/dashboard" className="hover:text-slate-300 transition-colors">Dashboard</Link>
          <span>/</span>
          <span className="text-slate-300">AI Argument Generator</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-100">AI Argument Generator</h1>
        <p className="text-sm text-slate-500 mt-1">Generate structured For / Against arguments for any debate statement using Claude AI.</p>
      </div>

      {/* Step 1: Pick debate + statement */}
      <div className="rounded-2xl border border-slate-800 bg-dr-card p-5 mb-5 space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">1 · Select target</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Debate</label>
            <select
              value={debateId}
              onChange={e => { setDebateId(e.target.value); setHistory([]); setSelected(new Set()); setGenError(''); setAddError(''); setAddSuccess(''); }}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="">— choose a debate —</option>
              {debates.map(d => (
                <option key={d.id} value={d.id}>
                  {d.stat_title.length > 70 ? d.stat_title.slice(0, 70) + '…' : d.stat_title}
                  {d.stat_status === 'closed' ? ' [closed]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="arg-stmt" className="block text-xs text-slate-400">Statement to analyse</label>
              <button type="button" onClick={() => setMapOpen(true)} disabled={!graph}
                className="text-xs font-semibold text-blue-400 hover:text-blue-300 disabled:opacity-40">Choose on the map</button>
            </div>
            <select
              id="arg-stmt"
              value={stmtId}
              onChange={e => { setStmtId(e.target.value); setHistory([]); setSelected(new Set()); setGenError(''); setAddError(''); setAddSuccess(''); }}
              disabled={!debateId || statements.length === 0}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 focus:border-blue-500 focus:outline-none disabled:opacity-50"
            >
              <option value="">— choose a statement —</option>
              {statements.map(s => (
                <option key={s.id} value={s.id}>
                  [{s.stat_type}{s.stat_direction ? ` · ${s.stat_direction}` : ''}] {s.stat_title.length > 55 ? s.stat_title.slice(0, 55) + '…' : s.stat_title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {mapOpen && graph && (
          <StatementGraphPicker data={graph} value={stmtId} onClose={() => setMapOpen(false)}
            onPick={id => { if (id !== stmtId) { setStmtId(id); setHistory([]); setSelected(new Set()); setGenError(''); setAddError(''); setAddSuccess(''); } }} />
        )}

        {currentStmt && (
          <p className="text-xs text-slate-500 leading-relaxed">
            Analysing: <span className="text-slate-300">{currentStmt.stat_title}</span>
          </p>
        )}
      </div>

      {/* Optional source material */}
      {stmtId && (
        <div className="rounded-2xl border border-slate-800 bg-dr-card p-5 mb-5 space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Source material <span className="normal-case tracking-normal font-normal text-slate-600">(optional)</span></p>
            <p className="mt-1 text-xs text-slate-500">Give the AI web pages, files, items from this Society’s Documents or text to draw claims, evidence and rebuttals from. They’re read when you press Generate and sent to this Society’s AI to analyse; new.vote doesn’t keep them.</p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-slate-400">Web addresses <span className="text-slate-600">(up to 3)</span></label>
            {srcUrls.map((u, i) => (
              <div key={i} className="flex gap-2">
                <input type="url" value={u} onChange={e => setSrcUrls(l => l.map((x, j) => j === i ? e.target.value : x))} placeholder="https://…"
                  aria-label={`Web address ${i + 1}`}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 focus:border-blue-500 focus:outline-none" />
                {(srcUrls.length > 1 || u) && (
                  <button type="button" onClick={() => setSrcUrls(l => l.length > 1 ? l.filter((_, j) => j !== i) : [''])} aria-label={`Remove web address ${i + 1}`}
                    className="rounded-lg border border-slate-700 px-2.5 text-xs text-slate-400 hover:text-slate-200">✕</button>
                )}
              </div>
            ))}
            {srcUrls.length < 3 && (
              <button type="button" onClick={() => setSrcUrls(l => [...l, ''])} className="text-xs text-blue-400 hover:text-blue-300">+ Another web address</button>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-slate-400">Files <span className="text-slate-600">(up to 3: PDF, Word, text, Markdown or HTML; 10 MB each)</span></label>
            {srcFiles.length > 0 && (
              <ul className="space-y-1">
                {srcFiles.map((f, i) => (
                  <li key={i} className="flex items-center gap-2 text-xs text-slate-300">
                    <span className="truncate">📄 {f.name}</span>
                    <span className="text-slate-600">{f.size > 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`}</span>
                    <button type="button" onClick={() => setSrcFiles(l => l.filter((_, j) => j !== i))} className="text-slate-500 hover:text-slate-200" aria-label={`Remove ${f.name}`}>✕</button>
                  </li>
                ))}
              </ul>
            )}
            {srcFiles.length < 3 && (
              <input type="file" multiple accept=".pdf,.docx,.txt,.md,.markdown,.html,.htm,.csv"
                onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; setSrcFiles(l => [...l, ...picked].slice(0, 3)); }}
                className="block text-xs text-slate-400 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-xs file:text-slate-200 hover:file:bg-slate-600" />
            )}
          </div>

 {debateSociety != null && (
            <DocumentPicker key={debateSociety} societyId={debateSociety} picked={srcDocs} onChange={setSrcDocs} max={5} />
          )}

          <div>
            <label htmlFor="src-text" className="block text-xs text-slate-400 mb-1">Or paste text</label>
            <textarea id="src-text" value={srcText} onChange={e => setSrcText(e.target.value)} rows={4} maxLength={60000} placeholder="e.g. a report summary, minutes, or notes"
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 focus:border-blue-500 focus:outline-none" />
          </div>

          {hasSources && (
            <fieldset className="space-y-2">
              <legend className="text-xs text-slate-400 mb-1">Use</legend>
              <label className="flex items-start gap-2 text-sm text-slate-200">
                <input type="radio" name="src-mode" checked={!srcOnly} onChange={() => setSrcOnly(false)} className="mt-1 accent-blue-500" />
                <span>My material and the AI’s own knowledge <span className="block text-xs text-slate-500">Your material comes first; the AI adds what it knows where that helps.</span></span>
              </label>
              <label className="flex items-start gap-2 text-sm text-slate-200">
                <input type="radio" name="src-mode" checked={srcOnly} onChange={() => setSrcOnly(true)} className="mt-1 accent-blue-500" />
                <span>Only my material <span className="block text-xs text-slate-500">Every argument comes from what you’ve given. There may be fewer of them.</span></span>
              </label>
            </fieldset>
          )}
        </div>
      )}

      {/* Step 2: Generate */}
      {stmtId && (
        <div className="rounded-2xl border border-slate-800 bg-dr-card p-5 mb-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">2 · Generate arguments</p>
              {quota && (
                <p className="text-xs text-slate-500">
                  {quota.remaining} generation{quota.remaining !== 1 ? 's' : ''} remaining this month
                  <span className="text-slate-700 mx-1">·</span>
                  {quota.used}/{quota.quota} used
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {history.length > 0 && (
                <span className="text-xs text-slate-500">{history.length === 1 ? '1 set kept' : `${history.length} sets kept`}</span>
              )}
              <button
                onClick={generate}
                disabled={generating || !!running || !stmtId || (quota?.remaining === 0)}
                className="flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2 text-sm font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50 transition-colors"
              >
                {generating || running ? (
                  <>
                    <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Generating…
                  </>
                ) : (
                  <>
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" />
                    </svg>
                    {session ? 'Regenerate' : 'Generate'}
                  </>
                )}
              </button>
            </div>
          </div>

          {ai && <CostLine ai={ai} regenerate={history.length > 0} hasSources={hasSources} />}

          {running && (
            <p role="status" aria-live="polite" className="text-xs text-fuchsia-300 mt-3">
              Generating arguments… This can take a minute or two. You can leave this page: the results are saved, and they’ll be here when you come back to this statement.
            </p>
          )}
          {quota?.remaining === 0 && (
            <p className="text-xs text-amber-400 mt-3">Monthly quota reached. Resets at the start of next month.</p>
          )}
          {genError && <p className="text-sm text-rose-400 mt-3">{genError}</p>}
          {upgrade && <div className="mt-3"><UpgradeInvite block={upgrade} /></div>}
        </div>
      )}

      {/* Step 3: Results */}
      {results && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">3 · Select items to add</p>
          </div>

          {history.length > 1 && session && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="arg-set" className="text-xs text-slate-400">Showing the set from</label>
                <select id="arg-set" value={session.id} onChange={e => { setViewId(e.target.value); setOpenFamilies(new Set()); }}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none">
                  {history.map((h, n) => {
                    const c = newCount(h);
                    return <option key={h.id} value={h.id}>{when(h.created_at)}{n === 0 ? ' (latest)' : ''} · {h.results.for.length} for, {h.results.against.length} against, {h.results.rebuttals.length} rebuttals{h.results.compared === true ? ` · ${c} new` : ''}</option>;
                  })}
                </select>
                {session.id !== history[0].id && (
                  <button type="button" onClick={() => setViewId(history[0].id)} className="text-xs text-blue-400 hover:text-blue-300">Back to the latest</button>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {session.results.compared === true
                  ? <>Each argument was compared with the earlier sets. <span className="text-emerald-400">New</span> ones make a point (or use evidence) not seen before; the rest are new versions of earlier arguments: open <em>All versions</em> to compare them and pick the best.</>
                  : session.results.compared === 'failed'
                    ? 'This set couldn’t be compared with the earlier ones, so its arguments aren’t linked to earlier versions.'
                    : 'This set was made before sets were compared, so its arguments aren’t linked to other versions.'}
                {' '}You can add arguments from any set.
              </p>
            </div>
          )}

          <div className="flex items-center justify-end -mt-2">
            <button onClick={selectAll} className="text-xs text-blue-400 hover:text-blue-300 transition-colors">
              Select all available
            </button>
          </div>

          {results.partial && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              The AI’s reply was cut short, so some arguments may be missing. These are the complete ones; Regenerate to try for a full set.
            </p>
          )}
          {results.sources?.length ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-3 text-xs text-slate-400">
              <p className="font-semibold text-slate-300">{results.only_sources ? 'Drawn only from your material:' : 'Drawn from your material and the AI’s own knowledge (marked AI):'}</p>
              <ul className="mt-1 space-y-0.5">
                {results.sources.map(x => <li key={x.label}><span className="font-mono text-slate-300">{x.label}</span> {x.name}{x.truncated ? <span className="text-amber-400"> (long: only the first part was used)</span> : null}</li>)}
              </ul>
            </div>
          ) : null}

          {allGroups.map(({ key, label, items }) => items.length > 0 && (
            <div key={key}>
              <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${
                key === 'for' ? 'text-emerald-400' : key === 'against' ? 'text-rose-400' : 'text-blue-400'
              }`}>{label}</p>
              <div className="space-y-3">
                {items.map((item, i) => card(session!, key, i, item))}
              </div>
            </div>
          ))}

          {earlier.length > 0 && (
            <div className="rounded-xl border border-slate-800">
              <button type="button" onClick={() => setShowEarlier(v => !v)} aria-expanded={showEarlier}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm text-slate-300 hover:bg-slate-800/40">
                <span>Earlier arguments not in this set <span className="text-slate-500">({earlier.length})</span></span>
                <span className="text-slate-500">{showEarlier ? '▾' : '▸'}</span>
              </button>
              {showEarlier && (
                <div className="space-y-3 border-t border-slate-800 p-3">
                  {earlier.map(v => <div key={`${v.sid}|${v.g}-${v.i}`}>{card(history.find(h => h.id === v.sid)!, v.g, v.i, v.item, true)}</div>)}
                </div>
              )}
            </div>
          )}

          {/* Add to debate */}
          <div className="sticky bottom-4 rounded-2xl border border-blue-800/30 bg-[#080d1a]/95 backdrop-blur-sm p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-200">
                {anySelected ? `${selected.size} item${selected.size !== 1 ? 's' : ''} selected` : 'No items selected'}
              </p>
              {addSuccess && <p className="text-xs text-emerald-400 mt-0.5">{addSuccess}</p>}
              {addError   && <p className="text-xs text-rose-400 mt-0.5">{addError}</p>}
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Link
                href={`/chamber?resolution=${debateId}`}
                target="_blank"
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-400 hover:text-slate-200 hover:border-slate-600 transition-colors"
              >
                View debate
              </Link>
              <button
                onClick={addSelected}
                disabled={!anySelected || adding}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
              >
                {adding ? 'Adding…' : 'Add to debate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
