'use client';

// The footer's Top tips switch. Switching on after every tip has been seen starts
// again from the first, and shows one straight away.

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { loadTips, saveTipState, TIPS_OPEN, TIPS_STATE } from './TopTips';

export default function TipsToggle({ className }: { className?: string }) {
  const { user } = useAuth();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadTips().then(d => setOn(d ? d.enabled : null));
    const changed = (e: Event) => setOn(!(e as CustomEvent<{ off: boolean }>).detail.off);
    window.addEventListener(TIPS_STATE, changed);
    return () => window.removeEventListener(TIPS_STATE, changed);
  }, [user]);

  if (!user || on === null) return null;

  async function flip() {
    if (busy) return;
    setBusy(true);
    const next = !on;
    // Back on: start again from the first tip if they had all been seen
    const d = next ? await loadTips() : null;
    const allSeen = !!d && d.tips.length > 0 && d.tips.every(t => d.seen.includes(t.id));
    await saveTipState(next ? { off: false, ...(allSeen ? { reset: true } : {}) } : { off: true });
    setOn(next);
    setBusy(false);
    if (next) window.dispatchEvent(new Event(TIPS_OPEN));
  }

  return (
    <button type="button" role="switch" aria-checked={on} onClick={flip} disabled={busy}
      title={on ? 'Top tips appear when you open Home. Switch them off.' : 'Switch Top tips on: they appear when you open Home.'}
      className={className ?? 'flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-blue-300'}>
      <span>💡 Top tips</span>
      <span className={`relative inline-flex h-4 w-7 flex-shrink-0 items-center rounded-full transition-colors ${on ? 'bg-blue-500' : 'bg-slate-700'}`}>
        <span className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${on ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
      </span>
      <span className="sr-only">{on ? 'on' : 'off'}</span>
    </button>
  );
}
