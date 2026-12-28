import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cleanHtml, fmtDate, loadIssue, textOf } from '@/lib/newsletter';
import BlogSubscribeForm from '@/components/BlogSubscribeForm';
import { NvMark } from '@/components/NvMark';
import { coverOf } from '@/lib/newsletterCovers';
import { getSession } from '@/lib/auth';

type Props = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';

// A sent newsletter issue, on the web ("View this issue in your browser"). A draft is shown only to
// signed-in Sys Admins, marked as a preview, so the link in a test copy works for them.
async function sentIssue(id: string) {
  const d = await loadIssue(id);
  if (!d) return null;
  if (d.issue.status === 'sent') return { ...d, draft: false };
  return (await getSession())?.isSysAdmin ? { ...d, draft: true } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await sentIssue((await params).id);
  if (!d) return { title: 'Newsletter — new.vote' };
  if (d.draft) return { title: `Draft: ${d.issue.title} — new.vote newsletter`, robots: { index: false, follow: false } };
  return { title: `${d.issue.title} — new.vote newsletter`, description: textOf(d.topics.map(t => t.title).join(' · ')).slice(0, 160) };
}

export default async function IssuePage({ params }: Props) {
  const d = await sentIssue((await params).id);
  if (!d) notFound();
  const { issue, topics } = d;
  const cover = coverOf(issue.cover_color);
  return (
    <div className="min-h-screen bg-dr-base py-16 px-4 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <nav className="flex items-center gap-2 text-xs text-slate-600 mb-10">
          <Link href="/" className="hover:text-slate-400 transition-colors">Home</Link>
          <span>/</span>
          <Link href="/blog" className="hover:text-slate-400 transition-colors">Blog and newsletter</Link>
          <span>/</span>
          <span className="text-slate-400 truncate max-w-48">{issue.title}</span>
        </nav>
        <Link href="/" className="mb-6 inline-flex items-center gap-3 no-underline" aria-label="new.vote">
          <NvMark className="h-8 w-auto" title="" />
          <span className="text-2xl font-extrabold tracking-tight text-slate-50">new<span className="text-blue-400">.vote</span></span>
        </Link>
        {d.draft && (
          <p className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            <strong>Draft preview.</strong> Only Sys Admins can see this page until the issue is sent; for anyone else this link shows “not found”.{' '}
            <Link href="/admin/newsletter" className="underline">Back to the newsletter editor</Link>
          </p>
        )}
        {/* The title page */}
        <section className="mb-8 rounded-2xl px-6 py-8 sm:px-9" style={{ background: cover.bg, color: cover.fg }}>
          <div className="mb-2 text-xs font-bold uppercase tracking-widest" style={{ color: cover.muted }}>Newsletter</div>
          <h1 className="mb-1 text-3xl font-extrabold leading-tight sm:text-4xl">{issue.title}</h1>
          {issue.sent_at && <p className="mb-6 text-sm" style={{ color: cover.muted }}>{fmtDate(issue.sent_at)}</p>}
          {issue.intro_html.trim() && (
            <div className="leading-relaxed [&_a]:underline [&_p]:mb-3" style={{ ['--cover-link' as string]: cover.link }}
              dangerouslySetInnerHTML={{ __html: cleanHtml(issue.intro_html).replace(/<a(?![^>]*\bstyle=)/g, '<a style="color:var(--cover-link)"') }} />
          )}
          {topics.length > 1 && (
            <>
              <p className="mb-2 mt-6 text-xs font-bold uppercase tracking-widest" style={{ color: cover.muted }}>In this issue</p>
              <ul className="list-disc space-y-1 pl-5">{topics.map(t => <li key={t.id}>{t.title}</li>)}</ul>
            </>
          )}
        </section>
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
                <h2 className="text-2xl font-bold text-slate-100 mb-4 leading-snug">
                  {t.published_at ? <Link href={`/blog/${t.slug}`} className="hover:text-blue-300">{t.title}</Link> : t.title}
                </h2>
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
