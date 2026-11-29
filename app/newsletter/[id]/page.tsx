import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cleanHtml, fmtDate, loadIssue, textOf } from '@/lib/newsletter';
import BlogSubscribeForm from '@/components/BlogSubscribeForm';
import { NvMark } from '@/components/NvMark';

type Props = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

// A sent newsletter issue, on the web ("View this issue in your browser")
async function sentIssue(id: string) {
  const d = await loadIssue(id);
  return d && d.issue.status === 'sent' ? d : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await sentIssue((await params).id);
  if (!d) return { title: 'Newsletter — new.vote' };
  return { title: `${d.issue.title} — new.vote newsletter`, description: textOf(d.topics.map(t => t.title).join(' · ')).slice(0, 160) };
}

export default async function IssuePage({ params }: Props) {
  const d = await sentIssue((await params).id);
  if (!d) notFound();
  const { issue, topics } = d;
  return (
    <div className="min-h-screen bg-dr-base py-16 px-4 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <nav className="flex items-center gap-2 text-xs text-slate-600 mb-10">
          <Link href="/" className="hover:text-slate-400 transition-colors">Home</Link>
          <span>/</span>
          <Link href="/blog" className="hover:text-slate-400 transition-colors">Newsletter</Link>
          <span>/</span>
          <span className="text-slate-400 truncate max-w-48">{issue.title}</span>
        </nav>
        <Link href="/" className="mb-6 inline-flex items-center gap-3 no-underline" aria-label="new.vote">
          <NvMark className="h-8 w-auto" title="" />
          <span className="text-2xl font-extrabold tracking-tight text-slate-50">new<span className="text-blue-400">.vote</span></span>
        </Link>
        <div className="text-xs font-semibold uppercase tracking-widest text-blue-400 mb-3">Newsletter</div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-50 mb-2 leading-tight">{issue.title}</h1>
        {issue.sent_at && <p className="text-sm text-slate-500 mb-10">{fmtDate(issue.sent_at)}</p>}
        {issue.intro_html.trim() && (
          <div className="dr-panel prose-dark rounded-2xl px-6 py-6 sm:px-9 mb-8" dangerouslySetInnerHTML={{ __html: cleanHtml(issue.intro_html) }} />
        )}
        <div className="space-y-8">
          {topics.map(t => (
            <article key={t.id} className="dr-panel rounded-2xl overflow-hidden">
              <div className="px-6 py-7 sm:px-9">
                {t.image_path && (
                  <figure className="float-left mb-3 mr-5 mt-1 w-1/2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={t.image_path} alt="" className="w-full rounded-lg" />
                    {t.image_credit && (
                      <figcaption className="mt-1 text-[11px] text-slate-500">
                        Picture: <a href={t.image_credit.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{t.image_credit.user}</a> on {t.image_credit.source}
                      </figcaption>
                    )}
                  </figure>
                )}
                <p className="text-xs text-slate-500 mb-1">{fmtDate(t.topic_date)}</p>
                <h2 className="text-2xl font-bold text-slate-100 mb-4 leading-snug">{t.title}</h2>
                <div className="prose-dark" dangerouslySetInnerHTML={{ __html: cleanHtml(t.body_html) }} />
                <div className="clear-both" />
              </div>
            </article>
          ))}
        </div>
        <div className="mt-14"><BlogSubscribeForm /></div>
      </div>
    </div>
  );
}
