import Link from 'next/link';
import type { LatestNews } from '@/lib/news';
import NewsThumb from './NewsThumb';

// The latest edition's top stories, as a card (About page, and the teaser for people who
// can't open the Society yet). `href` links to the News; without it the headlines are
// shown but locked, with a way to log in, register or ask to join.
export default function NewsHeadlines({ news, href, locked }: {
  news: LatestNews;
  href?: string;
  locked?: { loggedIn: boolean; here: string };
}) {
  const date = new Date(news.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
  const titleCls = 'block font-serif text-lg font-black uppercase tracking-tight text-slate-100';
  return (
    <section className="rounded-2xl border border-slate-800 bg-dr-card p-5">
      {href ? <Link href={href} className={`${titleCls} hover:text-blue-300`}>{news.title}</Link> : <h2 className={titleCls}>{news.title}</h2>}
      <p className="text-[11px] text-slate-500">{date}</p>
      <ul className="mt-3 divide-y divide-slate-800">
        {news.stories.map(s => (
          <li key={s.cluster_id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
            <NewsThumb src={s.image} />
            <div className="min-w-0">
            {href
              ? <Link href={href} className="text-sm font-semibold leading-snug text-slate-200 hover:text-blue-300">{s.title}</Link>
              : <p className="text-sm font-semibold leading-snug text-slate-200">{s.title}</p>}
            <p className="mt-0.5 text-[11px] text-slate-500">{s.section_heading ? `${s.section_heading} · ` : ''}{s.source}</p>
            </div>
          </li>
        ))}
      </ul>
      {href && <Link href={href} className="mt-3 inline-block text-xs text-blue-400 hover:text-blue-300">Read the full edition →</Link>}
      {locked && (
        <p className="mt-3 border-t border-slate-800 pt-3 text-xs text-slate-400">
          🔒 {locked.loggedIn ? 'Members read the full News. Ask to join to read it.' : (
            <>
              <Link href={`/login?next=${encodeURIComponent(locked.here)}`} className="font-semibold text-blue-400 hover:text-blue-300">Log in</Link>
              {' or '}
              <Link href={`/register?next=${encodeURIComponent(locked.here)}`} className="font-semibold text-blue-400 hover:text-blue-300">register</Link>
              {' to read the full News.'}
            </>
          )}
        </p>
      )}
    </section>
  );
}
