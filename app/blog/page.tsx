import type { Metadata } from 'next';
import Link from 'next/link';
import { publishedPosts, type BlogPost } from '@/lib/blogPosts';
import { postPath, summaryOf } from '@/lib/blogText';
import BlogSubscribeForm from '@/components/BlogSubscribeForm';
import pool from '@/lib/db';
import { fmtDate } from '@/lib/newsletter';
import { coverOf } from '@/lib/newsletterCovers';

export const dynamic = 'force-dynamic';

type SentIssue = { id: string; title: string; sent_at: string; topics: string[]; cover_color: string | null; image: string | null };

// Sent newsletter issues, newest first, with their topic titles and title image (the first topic's picture)
async function sentIssues(): Promise<SentIssue[]> {
  try {
    const { rows } = await pool.query(
      `SELECT i.id, i.title, i.sent_at, i.cover_color,
              COALESCE(array_agg(t.title ORDER BY t.position) FILTER (WHERE t.id IS NOT NULL), '{}') AS topics,
              (SELECT x.image_path FROM newsletter_topics x WHERE x.issue_id = i.id ORDER BY x.position, x.topic_date DESC LIMIT 1) AS image
       FROM newsletter_issues i LEFT JOIN newsletter_topics t ON t.issue_id = i.id
       WHERE i.status = 'sent' GROUP BY i.id ORDER BY i.sent_at DESC LIMIT 50`);
    return rows;
  } catch { return []; }
}

export const metadata: Metadata = {
  title: 'Blog and newsletter — new.vote',
  description: 'Thoughts on structured debate, product decisions, and building in public from the new.vote team.',
};

export default async function BlogPage() {
  const [posts, issues] = await Promise.all([publishedPosts(), sentIssues()]);

  return (
    <div className="min-h-screen bg-dr-base py-16 px-4 sm:px-6">
      <div className="mx-auto max-w-4xl">

        <div className="mb-12">
          <div className="text-xs font-semibold uppercase tracking-widest text-blue-400 mb-3">Blog and newsletter</div>
          <h1 className="text-4xl font-extrabold text-slate-50 mb-4">Powering local and national debate.</h1>
          <p className="text-slate-400 text-sm leading-relaxed max-w-xl">
            Thoughts on structured debate, product decisions, and the thinking behind new.vote.
          </p>
        </div>

        {posts.length === 0 && issues.length === 0 && (
          <div className="card-dr p-12 text-center mb-12">
            <h2 className="text-lg font-semibold text-slate-100 mb-2">First post coming soon</h2>
            <p className="text-sm text-slate-500 max-w-sm mx-auto">Subscribe below to be notified when we publish.</p>
          </div>
        )}

        {posts.length > 0 && (
          <div className="mb-14">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-slate-500">Latest posts</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              {posts.map((post, i) => <PostCard key={post.id} post={post} first={i === 0} />)}
            </div>
          </div>
        )}

        {issues.length > 0 && (
          <div className="mb-12 space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-widest text-slate-500">Latest newsletter</h2>
            <LatestIssue i={issues[0]} />
            {issues.length > 1 && (
              <>
                <h2 className="pt-4 text-sm font-semibold uppercase tracking-widest text-slate-500">Earlier issues</h2>
                <div className="space-y-3">{issues.slice(1).map(i => <ArchivedIssue key={i.id} i={i} />)}</div>
              </>
            )}
          </div>
        )}

        <BlogSubscribeForm />
      </div>
    </div>
  );
}

function PostCard({ post, first }: { post: BlogPost; first: boolean }) {
  return (
    <Link href={postPath(post.slug)} className={`group card-dr dr-post overflow-hidden transition-all ${first ? 'sm:col-span-2' : ''}`}>
      {post.image_path && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.image_path} alt="" className={`w-full object-cover transition-transform duration-500 group-hover:scale-[1.02] ${first ? 'h-56 sm:h-72' : 'h-40'}`} />
      )}
      <div className="p-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">{fmtDate(post.published_at ?? post.topic_date)}</p>
        <h3 className={`mt-2 font-bold text-slate-100 group-hover:text-blue-300 transition-colors leading-snug ${first ? 'text-2xl sm:text-3xl font-extrabold' : 'text-lg'}`}>{post.title}</h3>
        <p className="mt-2 text-slate-400 text-sm leading-relaxed line-clamp-3">{summaryOf(post, 260)}</p>
        <p className="mt-4 text-sm font-semibold text-blue-400 group-hover:text-blue-300">Read more →</p>
      </div>
    </Link>
  );
}

// The newest issue: a large card with its title image (or its title-page colour)
function LatestIssue({ i }: { i: SentIssue }) {
  const cover = coverOf(i.cover_color);
  return (
    <Link href={`/newsletter/${i.id}`} className="group block overflow-hidden card-dr transition-all hover:border-blue-500/40">
      {i.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={i.image} alt="" className="h-56 w-full object-cover transition-transform duration-500 group-hover:scale-[1.02] sm:h-72" />
      ) : (
        <div className="h-28 w-full sm:h-36" style={{ background: cover.bg }} aria-hidden />
      )}
      <div className="p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">{fmtDate(i.sent_at)}</p>
        <h3 className="mt-2 text-2xl font-extrabold leading-tight text-slate-50 transition-colors group-hover:text-blue-300 sm:text-3xl">{i.title}</h3>
        {i.topics.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-sm text-slate-300">
            {i.topics.map(t => <li key={t} className="flex gap-2"><span className="text-blue-400" aria-hidden>›</span>{t}</li>)}
          </ul>
        )}
        <p className="mt-5 text-sm font-semibold text-blue-400 group-hover:text-blue-300">Read this issue →</p>
      </div>
    </Link>
  );
}

// An earlier issue: a compact row with a thumbnail
function ArchivedIssue({ i }: { i: SentIssue }) {
  const cover = coverOf(i.cover_color);
  return (
    <Link href={`/newsletter/${i.id}`} className="group flex items-stretch gap-4 overflow-hidden card-dr p-3 transition-all hover:border-blue-500/40">
      {i.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={i.image} alt="" className="h-20 w-28 flex-shrink-0 rounded-lg object-cover sm:w-36" />
      ) : (
        <div className="h-20 w-28 flex-shrink-0 rounded-lg sm:w-36" style={{ background: cover.bg }} aria-hidden />
      )}
      <div className="min-w-0 py-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h3 className="font-bold text-slate-100 transition-colors group-hover:text-blue-300">{i.title}</h3>
          <span className="text-xs text-slate-500">{fmtDate(i.sent_at)}</span>
        </div>
        {i.topics.length > 0 && <p className="mt-1 line-clamp-2 text-sm text-slate-400">{i.topics.join(' · ')}</p>}
      </div>
    </Link>
  );
}
