import Link from 'next/link';
import type { Metadata } from 'next';
import SectionIcon, { SECTION_TINT } from '@/components/SectionIcon';
import { LISTED_EXTENSIONS, PLAN_NAMES } from '@/lib/extensions';

export const metadata: Metadata = {
  title: 'Extensions',
  description: 'Optional add-ons a Society can switch on when it needs them, made and run by new.vote. The first is the Library: a catalogue with loans, reservations and reminders.',
};

export default function ExtensionsPage() {
  return (
    <div className="min-h-screen bg-dr-base">
      <section className="mx-auto max-w-5xl px-4 pb-16 pt-12 sm:px-6">
        <div className="mb-6 flex items-center gap-2 text-sm text-slate-500">
          <Link href="/" className="hover:text-slate-300">Home</Link><span>/</span><Link href="/features" className="hover:text-slate-300">Features</Link><span>/</span><span className="text-slate-300">Extensions</span>
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-lime-300/80">Extensions</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-100 sm:text-4xl">Add what your Society needs</h1>
        <p className="mt-3 max-w-2xl text-slate-300">
          Every Society gets debates, polls, discussions, calls, documents, events, projects and more. Extensions are for the things only some Societies need.
          They’re off until a Society Admin switches one on, in <strong className="text-slate-100">Manage society → Extensions</strong>, and switching one off keeps its data.
        </p>
        <p className="mt-2 max-w-2xl text-sm text-slate-400">
          Extensions are made and run by new.vote, with the same privacy and security as the rest of the platform: no code from anyone else runs on new.vote,
          and private Societies’ data stays encrypted.
        </p>

        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {LISTED_EXTENSIONS.map(e => (
            <li key={e.key}>
              <Link href={`/extensions/${e.key}`} className="block h-full rounded-2xl border border-slate-800 bg-dr-card p-5 transition-colors hover:border-slate-600">
                <div className="flex items-center gap-3">
                  <SectionIcon k={e.key} className={`h-8 w-8 ${SECTION_TINT[e.key] ?? 'text-slate-300'}`} strokeWidth={1.4} />
                  <div>
                    <h2 className="text-lg font-semibold text-slate-100">{e.name}</h2>
                    <p className="text-xs text-slate-400">{e.category} · {PLAN_NAMES[e.plan]} plan{e.status === 'beta' ? ' · Beta' : ''}</p>
                  </div>
                </div>
                <p className="mt-3 text-sm text-slate-300">{e.tagline}</p>
                <p className="mt-3 text-sm text-blue-400">Read more →</p>
              </Link>
            </li>
          ))}
          <li className="rounded-2xl border border-dashed border-slate-700 p-5 text-sm text-slate-400">
            <h2 className="text-base font-semibold text-slate-200">What should come next?</h2>
            <p className="mt-2">Tell us what your Society needs: equipment loans, membership fees, a shop, a rota… <Link href="/contact" className="text-blue-400 hover:underline">Suggest an extension</Link>.</p>
          </li>
        </ul>
      </section>
    </div>
  );
}
