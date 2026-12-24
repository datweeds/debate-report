import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SectionIcon, { SECTION_TINT } from '@/components/SectionIcon';
import { EXTENSIONS, extensionByKey, PLAN_NAMES } from '@/lib/extensions';

type Props = { params: Promise<{ key: string }> };

export function generateStaticParams() { return EXTENSIONS.map(e => ({ key: e.key })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = extensionByKey((await params).key);
  return e ? { title: `${e.name} extension`, description: e.tagline, ...(e.unlisted ? { robots: { index: false, follow: false } } : {}) } : {};
}

export default async function ExtensionPage({ params }: Props) {
  const e = extensionByKey((await params).key);
  if (!e) notFound();
  return (
    <div className="min-h-screen bg-dr-base">
      <section className="mx-auto max-w-4xl px-4 pb-16 pt-12 sm:px-6">
        <div className="mb-6 flex items-center gap-2 text-sm text-slate-500">
          <Link href="/" className="hover:text-slate-300">Home</Link><span>/</span><Link href="/extensions" className="hover:text-slate-300">Extensions</Link><span>/</span><span className="text-slate-300">{e.name}</span>
        </div>
        <div className="flex items-center gap-4">
          <SectionIcon k={e.key} className={`h-12 w-12 ${SECTION_TINT[e.key] ?? 'text-slate-300'}`} strokeWidth={1.3} />
          <div>
            <h1 className="text-3xl font-bold text-slate-100">{e.name}</h1>
            <p className="text-sm text-slate-400">{e.category} · {PLAN_NAMES[e.plan]} plan · {e.status === 'beta' ? 'Beta' : 'Stable'} · version {e.version}</p>
          </div>
        </div>
        <p className="mt-5 text-lg text-slate-200">{e.tagline}</p>
        <p className="mt-3 text-slate-300">{e.description}</p>

        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {e.highlights.map(h => (
            <li key={h.title} className="rounded-2xl border border-slate-800 bg-dr-card p-4">
              <h2 className="text-sm font-semibold text-slate-100">{h.title}</h2>
              <p className="mt-1 text-sm text-slate-400">{h.text}</p>
            </li>
          ))}
        </ul>

        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <section>
            <h2 className="text-base font-semibold text-slate-100">Who it’s for</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">{e.forWhom.map(f => <li key={f}>{f}</li>)}</ul>
          </section>
          <section>
            <h2 className="text-base font-semibold text-slate-100">What it stores</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">{e.stores.map(f => <li key={f}>{f}</li>)}</ul>
          </section>
        </div>

        <section className="mt-8 rounded-2xl border border-slate-800 bg-dr-card p-5">
          <h2 className="text-base font-semibold text-slate-100">Switching it on</h2>
          <p className="mt-1 text-sm text-slate-300">
            A Society Admin opens <strong className="text-slate-100">Manage society → Extensions</strong> and switches on {e.name}. It’s included in the {PLAN_NAMES[e.plan]} plan
            (while plans are being introduced, every Society can use it). Switching it off hides it for everyone and keeps its data.
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <Link href={e.guide} className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500">Read the {e.name} guide</Link>
            <Link href="/dashboard/societies" className="rounded-lg border border-slate-700 px-4 py-2 text-slate-200 hover:border-slate-500">Manage your Society</Link>
          </div>
        </section>
      </section>
    </div>
  );
}
