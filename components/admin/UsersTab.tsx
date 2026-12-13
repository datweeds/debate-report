'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { joinedViaLabel } from '@/lib/joinedVia';
import SignupAlertsCard from './SignupAlertsCard';

// System Admin → Users: everyone on new.vote by public username, when they signed up, and the
// Societies they belong to, with when and how they joined each.

type Membership = { id: number; name: string; joined_at: string; joined_via: string | null; invite_label?: string | null; admin: boolean; owner: boolean; closed: boolean };
type User = { id: string; handle: string; created_at: string; tier: string | null; is_sys_admin: boolean; deleted: boolean; under18: boolean | null; societies: Membership[] };

const TIER: Record<string, string> = { follower: 'Follower', voter: 'Voter', debater: 'Debater', moderator: 'Society Admin' };
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const chip = 'rounded border px-1.5 text-[10px] font-semibold';

export default function UsersTab() {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [withDeleted, setWithDeleted] = useState(false);
  const [data, setData] = useState<{ users: User[]; total: number; limit: number } | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => { const t = setTimeout(() => setSearched(query.trim()), 300); return () => clearTimeout(t); }, [query]);
  useEffect(() => {
    const qs = new URLSearchParams({ ...(searched ? { q: searched } : {}), ...(withDeleted ? { deleted: '1' } : {}) });
    fetch(`/api/admin/users?${qs}`, { cache: 'no-store' })
      .then(async r => { if (r.ok) { setData(await r.json()); setError(''); } else setError('Couldn’t load users.'); })
      .catch(() => setError('Couldn’t load users.'));
  }, [searched, withDeleted]);

  const toggle = (id: string) => setOpen(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-4">
      <SignupAlertsCard />
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by username…" aria-label="Search users by username"
          className="w-64 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-600 focus:border-blue-500 focus:outline-none" />
        <label className="flex items-center gap-1.5 text-xs text-slate-400">
          <input type="checkbox" checked={withDeleted} onChange={e => setWithDeleted(e.target.checked)} className="accent-blue-500" /> Include deleted accounts
        </label>
        {data && <span className="ml-auto text-xs text-slate-500">{data.total} user{data.total === 1 ? '' : 's'}{data.total > data.users.length ? `, newest ${data.users.length} shown: search to narrow` : ''}</span>}
      </div>
      {error && <p className="text-sm text-rose-400">{error}</p>}
      {!data ? <div className="h-32 animate-pulse rounded-2xl bg-slate-800/40" /> : data.users.length === 0 ? (
        <p className="rounded-2xl border border-slate-800 p-6 text-center text-sm text-slate-500">No users match.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <caption className="sr-only">Users, newest first</caption>
            <thead className="bg-slate-900/60 text-xs text-slate-400">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">Username</th>
                <th scope="col" className="px-3 py-2 font-semibold">Signed up</th>
                <th scope="col" className="px-3 py-2 font-semibold">Role</th>
                <th scope="col" className="px-3 py-2 font-semibold">Societies</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {data.users.map(u => (
                <tr key={u.id} className="align-top">
                  <th scope="row" className="px-3 py-2.5 font-normal">
                    <span className={`font-mono ${u.deleted ? 'text-slate-500 line-through' : 'text-slate-200'}`}>@{u.handle}</span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {u.is_sys_admin && <span className={`${chip} border-violet-500/40 bg-violet-500/10 text-violet-300`}>Sys Admin</span>}
                      {u.under18 && <span className={`${chip} border-amber-500/40 bg-amber-500/10 text-amber-300`}>Under 18</span>}
                      {u.deleted && <span className={`${chip} border-slate-600 text-slate-400`}>Account deleted</span>}
                    </span>
                  </th>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-400">{day(u.created_at)}</td>
                  <td className="px-3 py-2.5 text-slate-400">{TIER[u.tier ?? ''] ?? u.tier ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    {u.societies.length === 0 ? <span className="text-slate-600">None</span> : (
                      <>
                        <button onClick={() => toggle(u.id)} aria-expanded={open.has(u.id)} className="text-xs text-blue-400 hover:text-blue-300">
                          {u.societies.length} Societ{u.societies.length === 1 ? 'y' : 'ies'} {open.has(u.id) ? '▾' : '▸'}
                        </button>
                        {open.has(u.id) && (
                          <ul className="mt-1.5 space-y-1 text-xs">
                            {u.societies.map(s => (
                              <li key={s.id} className="text-slate-400">
                                <Link href={`/society/${s.id}`} className="text-slate-200 hover:text-blue-300">{s.name}</Link>
                                {s.owner ? <span className="text-emerald-300"> · owner</span> : s.admin ? <span className="text-blue-300"> · Society Admin</span> : null}
                                {s.closed && <span className="text-amber-300"> · closed</span>}
                                <span className="text-slate-500"> · joined {day(s.joined_at)} · {joinedViaLabel(s.joined_via, s.invite_label)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
