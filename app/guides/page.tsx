import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/auth';

export const metadata: Metadata = { title: 'Guides', description: 'Guides to new.vote for guests, members and Society admins.' };

const GUIDES = [
  { href: '/guides/guest', title: 'Guest guide', text: 'What you can see and do without an account, and what opens up when you join or create a Society.', members: false },
  { href: '/guides/member', title: 'Member guide', text: 'Joining a Society, debating, voting in polls, discussions and calls, and working together.', members: true },
  { href: '/guides/debate', title: 'Debate guide', text: 'How debating works in depth: the parts of an argument, reading a debate, voting, adding arguments and spotting fallacies.', members: false },
  { href: '/guides/admin', title: 'Admin guide', text: 'For Society Admins: what new.vote is for, configuring a Society, its tools, and your responsibilities.', members: true },
  { href: '/guides/projects', title: 'Project Manager’s guide', text: 'Planning and running a project: the AI Project Planner, tasks and sub-tasks, the team and its workload, dependencies, milestones and status reports.', members: false },
  { href: '/guides/library', title: 'Library guide', text: 'Running a lending library with the Library extension: cataloguing, lending, reservations, reminders, the library link, importing from LibraryThing and analytics.', members: false },
  { href: '/guides/society-admin-procedure', title: 'Society Admin procedure', text: 'What every Society Admin agrees to check and do, each week, month and year, to keep members safe.', members: false },
  { href: '/guides/age-check', title: 'Proving your age', text: 'Coming in 2027: why we’ll ask, the ways you’ll be able to (a digital wallet or a face check on your device), and your privacy.', members: false },
  { href: '/young-people', title: 'For young people', text: 'Our rules and how we look after your information, in plain words, for members aged 16 and 17.', members: false },
];

// Logged-out visitors see only the Guest guide
export default async function GuidesPage() {
  const loggedIn = !!(await getSession().catch(() => null));
  const shown = GUIDES.filter(g => loggedIn || !g.members);
  return (
    <div className="min-h-screen bg-dr-base">
      <section className="mx-auto flex max-w-4xl flex-col gap-4 px-4 pb-6 pt-12 sm:px-6">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-100 sm:text-4xl">Guides</h1>
        <p className="max-w-2xl text-lg leading-relaxed text-slate-400">Everything you need to take part in, or run, a Society on new.vote.</p>
      </section>
      <section className="mx-auto grid max-w-4xl gap-4 px-4 pb-16 sm:grid-cols-3 sm:px-6">
        {shown.map(g => (
          <Link key={g.href} href={g.href} className="dr-panel flex flex-col gap-2 rounded-2xl p-5 transition-colors hover:border-blue-500/60"
            {...('external' in g && g.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
            <h2 className="text-lg font-semibold text-slate-100">{g.title}</h2>
            <p className="flex-1 text-sm leading-relaxed text-slate-400">{g.text}</p>
            <span className="text-sm font-semibold text-blue-400">{'external' in g && g.external ? 'Open ↗' : 'Read →'}</span>
          </Link>
        ))}
        {!loggedIn && (
          <div className="flex flex-col justify-center gap-2 rounded-2xl border border-dashed border-blue-900/50 p-5 text-sm text-slate-400 sm:col-span-2">
            <p>The Member and Admin guides are for people with an account.</p>
            <p><Link href="/login" className="text-blue-400 hover:text-blue-300">Log in</Link> or <Link href="/pricing" className="text-blue-400 hover:text-blue-300">sign up free</Link> to read them.</p>
          </div>
        )}
      </section>
    </div>
  );
}
