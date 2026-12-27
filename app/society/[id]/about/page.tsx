import pool from '@/lib/db';
import StartSocietyCard from '@/components/StartSocietyCard';
import ReportButton from '@/components/ReportButton';
import { loadSocietyPage } from '@/lib/societyPage';
import JoinPanel from '@/components/societies/JoinPanel';
import ContactAdminsLink from '@/components/societies/ContactAdminsLink';
import SocietyMetrics from '@/components/societies/SocietyMetrics';
import { lastActivity, memberCounts } from '@/lib/societyActivity';
import { TopicLozenge } from '@/components/societies/societyFind';
import { isAdult } from '@/lib/areas';
import { societyContact } from '@/lib/adminObligations';
import Link from 'next/link';
import { latestNews } from '@/lib/news';
import NewsHeadlines from '@/components/news/NewsHeadlines';
import SocietyDescription from '@/components/societies/SocietyDescription';

export const dynamic = 'force-dynamic';

// About: the Society's tagline, picture, description, moderators and a way to contact them.
export default async function SocietyAboutPage({ params }: { params: Promise<{ id: string }> }) {
  const rawId = (await params).id;
  const { society, session, access } = await loadSocietyPage(rawId);
  const [{ rows: [extra] }, { rows: moderators }, members, active] = await Promise.all([
    pool.query('SELECT description, hero_image_credit, contact_email IS NOT NULL AND contact_email <> \'\' AS can_contact, created_at, topics, (SELECT label FROM areas WHERE id = customers.area_id) AS area FROM customers WHERE id = $1', [society.id]),
    pool.query(
      `SELECT u.user_handle, u.user_full_name FROM customer_roles r JOIN users u ON u.id::text = r.user_id
       WHERE r.tenant_id = $1 AND r.role = 'customer_admin' AND u.age_band IS DISTINCT FROM '16-17'
       ORDER BY u.user_handle`, [society.id]),
    memberCounts([society.id]),
    lastActivity([society.id]),
  ]);
  const lastActive = active.get(society.id);
  // Questions go to the Society's contact email, or its owner's account email
  const canContact = !!(await societyContact(society.id)).email;
  const accountEmail = session ? (await pool.query('SELECT email FROM users WHERE id = $1', [session.sub])).rows[0]?.email ?? null : null;
  const news = access.canEnter && !access.disabled.includes('news')
    ? await latestNews(society.id, society.name).catch(() => null) : null;
  const newsHref = `/society/${society.slug || society.id}/news`;
  const credit = extra?.hero_image_credit as { source: string; user: string; url: string } | null;
  const Credit = ({ cls }: { cls: string }) => credit ? (
    <p className={`-mt-1 text-[11px] text-slate-500 ${cls}`}>
      Photo: <a href={credit.url} target="_blank" rel="noopener noreferrer nofollow" className="hover:underline">{credit.user || 'unknown'} on {credit.source}</a>
    </p>
  ) : null;
  const showArea = extra?.area && await isAdult(session);   // Areas are shown to adults only
  const visibility = society.visibility === 'public' ? 'Public: anyone can see it'
    : society.visibility === 'apply' ? 'Private: listed publicly, members join by request' : 'Private: by invitation';
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem] items-start">
      <div className="space-y-6 min-w-0">
        <JoinPanel id={rawId} section="about" why="Members take part in its discussions, polls, tasks and meetings." />
        {/* Phones: the picture comes first, under the Society's name (wide screens: in the side column) */}
        {society.hero_image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={society.hero_image} alt={society.name} className="w-full max-h-[26rem] rounded-2xl border border-slate-800 object-cover lg:hidden" />
        )}
        {society.hero_image && <Credit cls="lg:hidden" />}
        {society.hero_text && <p className="text-xl sm:text-2xl text-slate-200 leading-relaxed">{society.hero_text}</p>}
        {extra?.description
          ? <div className="rounded-2xl border border-slate-800 bg-dr-card p-5"><SocietyDescription text={extra.description} /></div>
          : <p className="text-sm text-slate-500">This Society hasn&apos;t written a description yet.</p>}
        {(extra?.topics?.length > 0 || showArea) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {showArea && <span className="text-xs text-emerald-300/90">📍 {extra.area}</span>}
            {(extra.topics as string[]).map(t => <TopicLozenge key={t} topic={t} />)}
          </div>
        )}
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 text-sm">
          <div className="rounded-xl border border-slate-800 bg-dr-card px-4 py-3"><dt className="text-[11px] uppercase tracking-wider text-slate-500">Who can see it</dt><dd className="mt-1 text-slate-200">{visibility}</dd></div>
          <div className="rounded-xl border border-slate-800 bg-dr-card px-4 py-3"><dt className="text-[11px] uppercase tracking-wider text-slate-500">Members</dt><dd className="mt-1 text-slate-200">{members.get(society.id) ?? 0}</dd></div>
          <div className="rounded-xl border border-slate-800 bg-dr-card px-4 py-3"><dt className="text-[11px] uppercase tracking-wider text-slate-500">Most recent activity</dt>
            <dd className="mt-1 text-slate-200">{lastActive ? new Date(lastActive).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : 'None yet'}</dd></div>
          <div className="rounded-xl border border-slate-800 bg-dr-card px-4 py-3"><dt className="text-[11px] uppercase tracking-wider text-slate-500">Society Admins</dt>
            <dd className="mt-1 text-slate-200">{moderators.map(m => m.user_full_name ? `${m.user_full_name} (@${m.user_handle})` : `@${m.user_handle}`).join(', ') || '—'}</dd></div>
        </dl>
        {society.visibility !== 'public' && (
          <p className="text-xs text-slate-500">Society Admins can invite named guests to look around this Society, read-only, for up to 14 days before they join.</p>
        )}
        <SocietyMetrics societyId={society.id} disabled={access.disabled} />
        {(access.isMember || access.isModerator) && <p className="text-xs"><Link href={`/society/${society.id}/messages?compose=admins`} className="text-blue-400 underline-offset-2 hover:underline">Message the Society Admins</Link> <span className="text-slate-500">· your conversations: <Link href={`/society/${society.id}/messages`} className="text-blue-400 hover:underline">Messages</Link></span></p>}
        {canContact && <ContactAdminsLink societyId={society.id} societyName={society.name} loggedIn={!!session} accountEmail={accountEmail} />}
      </div>
      <aside className="space-y-4">
        {society.hero_image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={society.hero_image} alt="" className="hidden w-full max-h-[26rem] rounded-2xl border border-slate-800 object-cover lg:block" />
        )}
        {society.hero_image && <Credit cls="hidden lg:block" />}
        {news && (session
          ? <NewsHeadlines news={news} href={newsHref} />
          : <NewsHeadlines news={news} locked={{ loggedIn: false, here: `/society/${society.slug || society.id}/about` }} />)}
        <StartSocietyCard where="about" />
        <div className="px-1"><ReportButton kind="society" id={String(society.id)} what="this Society" label="Report this Society" /></div>
      </aside>
    </div>
  );
}
