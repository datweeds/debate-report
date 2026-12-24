'use client';

// Choose a statement on the debate's argument map (the Chamber's own graph, read-only), so the
// structure isn't lost as it is in a flat list. Click a statement, then "Use this statement".
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { ChamberStatement, ChamberRelationship } from '@/components/chamber/ChamberGraph';

const ChamberGraph = dynamic(() => import('@/components/chamber/ChamberGraph'), { ssr: false });

export type GraphData = {
  resolution: { id: string; stat_title: string; stat_description: string | null; created_by: string | null };
  statements: ChamberStatement[];
  relationships: ChamberRelationship[];
};

const TYPE_LABEL: Record<string, string> = { resolution: 'Resolution', framework: 'Framework', claim: 'Claim', warrant: 'Warrant', evidence: 'Evidence', impact: 'Impact', rebuttal: 'Rebuttal', turn: 'Turn' };
const noop = () => {};

export default function StatementGraphPicker({ data, value, onPick, onClose }: {
  data: GraphData; value: string; onPick: (id: string) => void; onClose: () => void;
}) {
  const [picked, setPicked] = useState(value || data.resolution.id);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [onClose]);

  const statements = data.statements.filter(s => !s.retracted_at);
  const ids = new Set([data.resolution.id, ...statements.map(s => s.id)]);
  const relationships = data.relationships.filter(r => ids.has(r.stat_id_supported) && ids.has(r.stat_id_supported_by));
  const p = picked === data.resolution.id ? { stat_type: 'resolution', stat_title: data.resolution.stat_title, stat_direction: null, stat_ref: null }
    : statements.find(s => s.id === picked);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-2 backdrop-blur-sm sm:p-6" role="dialog" aria-modal="true" aria-label="Choose a statement on the map" onClick={onClose}>
      <div className="flex h-full max-h-[900px] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#080d1a] shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-slate-100">Choose the statement to analyse</h2>
            <p className="text-xs text-slate-500">Click a statement on the map. Drag to move around; scroll or pinch to zoom.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg px-2 py-1 text-lg leading-none text-slate-400 hover:bg-slate-800 hover:text-slate-100">×</button>
        </div>
        <div className="relative min-h-0 flex-1">
          <ChamberGraph
            resolution={data.resolution} statements={statements} relationships={relationships}
            selectedId={picked} userId={null} metrics={null}
            onNodeClick={setPicked} onUpdateNode={noop} onRetractNode={noop} onCreateChild={noop}
            onChat={noop} onVote={noop} onDescriptionPopup={setPicked}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-slate-300">
            {p ? <><span className="mr-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-300">
              {p.stat_ref ? `${p.stat_ref} · ` : ''}{TYPE_LABEL[p.stat_type] ?? p.stat_type}{p.stat_direction ? ` · ${p.stat_direction}` : ''}</span>{p.stat_title}</> : 'Nothing chosen'}
          </p>
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500">Cancel</button>
          <button type="button" disabled={!p} onClick={() => { onPick(picked); onClose(); }}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50">Use this statement</button>
        </div>
      </div>
    </div>
  );
}
