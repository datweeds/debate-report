import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import BlogSubscribeForm from '@/components/BlogSubscribeForm';
import { getSession } from '@/lib/auth';
import { isPublished, postBySlug } from '@/lib/blogPosts';
import { cleanHtml } from '@/lib/cleanHtml';
import { fmtDate } from '@/lib/newsletter';
import { postUrl, SITE_URL, summaryOf } from '@/lib/blogText';

interface Props { params: Promise<{ slug: string }> }
export const dynamic = 'force-dynamic';

// A blog post. A draft is shown only to signed-in Sys Admins, marked as a preview.
async function visiblePost(slug: string) {
  const p = await postBySlug(slug);
  if (!p) return null;
  if (isPublished(p)) return { p, draft: false };
  return (await getSession())?.isSysAdmin ? { p, draft: true } : null;
}
const absolute = (src: string) => /^https?:\/\//.test(src) ? src : `${SITE_URL}${src.startsWith('/') ? '' : '/'}${src}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await visiblePost((await params).slug);
  if (!d) return { title: 'Post not found' };
  const { p } = d;
  const description = summaryOf(p, 200);
  return {
    title: `${d.draft ? 'Draft: ' : ''}${p.title} — new.vote`,
    description,
    alternates: { canonical: postUrl(p.slug) },
    ...(d.draft ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: p.title, description, type: 'article', url: postUrl(p.slug), siteName: 'new.vote',
      publishedTime: p.published_at ? new Date(p.published_at).toISOString() : undefined,
      images: p.image_path ? [{ url: absolute(p.image_path) }] : [],
    },
    twitter: { card: p.image_path ? 'summary_large_image' : 'summary', title: p.title, description, images: p.image_path ? [absolute(p.image_path)] : [] },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const d = await visiblePost((await params).slug);
  if (!d) notFound();
  const { p, draft } = d;
  const url = postUrl(p.slug);
  const share = [
    ['LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`],
    ['X', `https://x.com/intent/post?text=${encodeURIComponent(p.title)}&url=${encodeURIComponent(url)}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`],
  ] as const;

  return (
    <div className="min-h-screen bg-dr-base py-16 px-4 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <nav className="flex items-center gap-2 text-xs text-slate-600 mb-10">
          <Link href="/" className="hover:text-slate-400 transition-colors">Home</Link>
          <span>/</span>
          <Link href="/blog" className="hover:text-slate-400 transition-colors">Blog</Link>
          <span>/</span>
          <span className="text-slate-400 truncate max-w-48">{p.title}</span>
        </nav>

        {draft && (
          <p className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
            <strong>Draft preview.</strong> Only Sys Admins can see this post until it’s published; for anyone else this link shows “not found”.{' '}
            <Link href="/admin/newsletter" className="underline">Back to the editor</Link>
          </p>
        )}

        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-50 mb-4 leading-tight">{p.title}</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-8 pb-6 border-b border-slate-800 text-sm text-slate-500">
          <span>{fmtDate(p.published_at ?? p.topic_date)}</span>
          {p.issue_status === 'sent' && p.issue_id && (
            <><span className="text-slate-700">·</span><span>In the newsletter: <Link href={`/newsletter/${p.issue_id}`} className="text-blue-400 hover:underline">{p.issue_title}</Link></span></>
          )}
        </div>

        {p.image_path && (
          <figure className="mb-10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.image_path} alt="" className="w-full max-h-[28rem] rounded-xl object-cover" />
            {p.image_credit && (
              <figcaption className="mt-1.5 text-[11px] text-slate-500">
                Picture: <a href={p.image_credit.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{p.image_credit.user}</a> on {p.image_credit.source}
              </figcaption>
            )}
          </figure>
        )}

        <article className="dr-panel prose-dark rounded-2xl px-6 py-7 sm:px-9 sm:py-9" dangerouslySetInnerHTML={{ __html: cleanHtml(p.body_html) }} />

        <div className="mt-8 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-500">Share:</span>
          {share.map(([name, href]) => (
            <a key={name} href={href} target="_blank" rel="noopener noreferrer"
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-slate-100">{name}</a>
          ))}
        </div>

        <div className="mt-14 pt-8 border-t border-slate-800">
          <Link href="/blog" className="inline-flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
            All posts
          </Link>
        </div>
        <div className="mt-12"><BlogSubscribeForm compact /></div>
      </div>
    </div>
  );
}
