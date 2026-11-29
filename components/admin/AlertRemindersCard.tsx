'use client';

import { useEffect, useState } from 'react';

// Admin → Societies: emails to Society Admins about alerts they haven't dealt with.
export default function AlertRemindersCard() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { fetch('/api/admin/alert-reminders').then(r => r.ok ? r.json() : null).then(d => setOn(d?.on ?? false)).catch(() => {}); }, []);
  async function set(v: boolean) {
    if (v && !confirm('Start reminder emails? Society Admins with alerts already waiting over 2 days will be emailed within the hour.')) return;
    const r = await fetch('/api/admin/alert-reminders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: v }) });
    if (r.ok) setOn(v);
  }
  if (on === null) return null;
  return (
    <div className="rounded-2xl border border-slate-800 bg-dr-card p-5">
      <label className="flex items-start gap-3 text-sm text-slate-200">
        <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} className="mt-1 accent-blue-500" />
        <span>
          <span className="font-semibold">Remind and escalate unanswered alerts</span>
          <span className="mt-1 block text-xs text-slate-400">Email a Society&apos;s contact and Society Admins when an alert has waited 2 days (1 if someone under 18 is involved),
            and mark it overdue for you after 7 days (3). Overdue counts show on each Society below.</span>
        </span>
      </label>
    </div>
  );
}
