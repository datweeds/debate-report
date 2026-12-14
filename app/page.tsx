'use client';

import PrivacyTile from '@/components/PrivacyTile';
import FoundingOfferBanner from '@/components/FoundingOfferBanner';
import { TAGLINES } from '@/lib/taglines';
import { ClosingCta, OnlyHere, SectionHead, ThreeSteps, ToolkitStrip, UseCases } from '@/components/home/HomeSections';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import SocietyBrowser from '@/components/societies/SocietyBrowser';
import { AreaLabel, CardStats, PrivacyBadge, TopicLozenge, useTopicCounts, type Kind, type SocietyCard } from '@/components/societies/societyFind';
import { SUBJECTS } from '@/components/chamber/constants';

type Featured = { public: SocietyCard[]; private: SocietyCard[]; totals: { public: number; private: number } };

const SUBJECT_AREAS = SUBJECTS.map(s => ({ label: s.label, emoji: s.emoji, slug: s.key }));


export default function HomePage() {
  const { user } = useAuth();
  const [subjectsOpen, setSubjectsOpen] = useState(false);
  const [featured, setFeatured] = useState<Featured | null>(null);
  const [entering, setEntering] = useState<number | null>(null);
  const [browsing, setBrowsing] = useState<{ kind?: Kind; topic?: string } | null>(null);
  const topicCounts = useTopicCounts(user?.sub);
  // The most recent newsletter issue for the "From the Newsletter" card (undefined while loading)
  const [latestNews, setLatestNews] = useState<{ title: string; href: string; summary: string } | null | undefined>(undefined);
  useEffect(() => {
    fetch('/api/newsletter/latest')
      .then(r => r.ok ? r.json() : null)
      .then(d => setLatestNews(d?.latest ?? null))
      .catch(() => setLatestNews(null));
  }, []);
  // Nothing sent yet (or it couldn't load): the welcome article
  const newsCard = latestNews ?? (latestNews === null ? {
    title: 'Welcome to new.vote', href: '/blog/welcome-to-debate-report',
    summary: 'Structured, evidence-led debate for everyone. Here’s what we’re building, why it matters, and what comes next.',
  } : null);

  // A few Societies at random (the visitor's own private ones first)
  useEffect(() => {
    fetch('/api/societies/featured')
      .then(r => r.ok ? r.json() : null)
      .then(d => setFeatured(d ?? { public: [], private: [], totals: { public: 0, private: 0 } }))
      .catch(() => setFeatured({ public: [], private: [], totals: { public: 0, private: 0 } }));
  }, [user]); // re-fetch when login state changes

  // "Society House" makes that society the active one (so proposals/bills/
  // principles pages and new-debate creation are scoped to it too), then
  // lands on its own dashboard — not the all-societies overview.
  async function enterSociety(id: number) {
    if (entering) return;
    setEntering(id);
    try {
      const r = await fetch('/api/customer/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_id: id }),
      });
      if (r.ok) window.location.href = `/society/${id}/about`;   // members land on About; others see the join page
    } finally {
      setEntering(null);
    }
  }

  const publicSocieties  = featured?.public ?? [];
  // /#public-societies (e.g. "All societies" on a Society page): the section appears once
  // the list has loaded, so scroll to it then
  useEffect(() => {
    if (publicSocieties.length && window.location.hash === '#public-societies') {
      document.getElementById('public-societies')?.scrollIntoView({ block: 'start' });
    }
  }, [publicSocieties.length]);
  const privateSocieties = featured?.private ?? [];
  const browseAll = (kind: Kind, n: number, what: string) => (
    <div className="flex justify-center">
      <button type="button" onClick={() => setBrowsing({ kind })}
        className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:border-blue-500/60 hover:text-blue-300">
        {n > 4 ? `Browse all ${n} ${what}` : `Search ${what}`} →
      </button>
    </div>
  );

  return (
    <div className="flex flex-col">

      {/* ── Hero ──────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-dr-base pb-12 sm:pb-16">
        {/* Subtle dark background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#080c1a]"
        />
        {/* Subtle blue glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 -translate-y-1/2 h-[400px] w-[700px] rounded-full opacity-15"
          style={{ background: 'radial-gradient(ellipse, #3b82f6 0%, transparent 70%)' }}
        />

        {/* Full-width debate photo — replace the old strap line */}
        <div className="relative w-full overflow-hidden" style={{ height: '220px' }}>
          <img
            src="/images/chamber.jpg"
            alt="People engaged in discussion and debate"
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              objectPosition: '50% 35%',
              maskImage: 'radial-gradient(ellipse 82% 80% at 50% 50%, black 18%, transparent 100%)',
              WebkitMaskImage: 'radial-gradient(ellipse 82% 80% at 50% 50%, black 18%, transparent 100%)',
            }}
          />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 text-center pt-10 sm:pt-14">

          {/* Headline */}
          <h1 className="dr-hero-title mb-6 text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight">
            <span style={{ color: '#93c5fd' }}>Where groups</span>{' '}
            <span style={{ color: '#60a5fa' }}>reason it through</span><br />
            <span style={{ color: '#00d0ff' }}>and decide together</span>
          </h1>

          {/* Subtext */}
          <p className="mx-auto mb-4 max-w-2xl text-lg sm:text-xl text-slate-400 leading-relaxed">
            Give your group one place for discussions, documents, events and video calls, with projects,
            polls and debates when you need them. Everything a community needs, free to start.
          </p>
          <p className="mx-auto mb-10 max-w-2xl text-base text-slate-500 leading-relaxed">
            Public when you want to be heard, private and encrypted when you don’t.
          </p>

          <div className="flex flex-wrap justify-center gap-3">
            <a href="#societies" className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 transition-colors">Find a Society</a>
            <Link href="/features" className="rounded-lg border border-blue-700/50 px-5 py-3 text-sm font-semibold text-slate-200 hover:bg-blue-500/10 transition-colors">See all features</Link>
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs text-slate-400">
            {TAGLINES.map(t => (
              <span key={t} className="rounded-full border border-blue-900/40 px-3 py-1">{t}</span>
            ))}
          </div>
          <FoundingOfferBanner />
          <p className="mt-5 text-sm text-slate-500">
            New here?{' '}
            <a href="#how-it-works" className="text-blue-500 hover:text-blue-400 underline underline-offset-2 transition-colors">Learn how it works</a>.
          </p>
          <p className="mt-4 text-xs text-slate-600">
            Stay informed —{' '}
            <Link href="/blog" className="text-blue-500 hover:text-blue-400 underline underline-offset-2 transition-colors">
              read the newsletter &amp; subscribe
            </Link>
          </p>
        </div>
      </section>

      {/* ── Society lists ─────────────────────────────────────── */}
      <div id="societies" className="scroll-mt-24 bg-dr-base px-4 sm:px-6 pb-4 space-y-4">
        <div className="mx-auto max-w-5xl space-y-4">

          {browsing && <SocietyBrowser initial={browsing} onClose={() => setBrowsing(null)} />}
          {featured === null && (
            <div className="card-dr px-5 py-6 text-center text-slate-600 text-sm italic">Loading societies…</div>
          )}

          {/* Public Societies */}
          {publicSocieties.length > 0 && (
            <section id="public-societies" aria-labelledby="public-societies-h" className="scroll-mt-24 space-y-4 pt-4">
              <SectionHead id="public-societies-h" eyebrow="Open to everyone" title="Public Societies" />
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {publicSocieties.map(s => (
                  <SocietyTile key={s.id} s={s} entering={entering === s.id} onEnter={() => enterSociety(s.id)} chamber />
                ))}
              </ul>
              {browseAll('public', featured?.totals.public ?? 0, 'public Societies')}
            </section>
          )}

          {/* Private Societies: Apply ones for everyone, Invite ones for their members */}
          {privateSocieties.length > 0 && (
            <section aria-labelledby="private-societies-h" className="space-y-4 pt-8">
              <SectionHead id="private-societies-h" eyebrow="For 2 or more people collaborating in private" title="Private Societies" />
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {privateSocieties.map(s => (
                  <SocietyTile key={s.id} s={s} entering={entering === s.id} onEnter={() => enterSociety(s.id)} chamber={s.isMember} />
                ))}
              </ul>
              {browseAll('private', featured?.totals.private ?? 0, 'private Societies')}
            </section>
          )}

        </div>
      </div>

      {/* ── Privacy: kept prominent, straight after the Societies ── */}
      <div className="bg-dr-base px-4 sm:px-6 pb-4">
        <div className="mx-auto max-w-5xl">
          <PrivacyTile />
        </div>
      </div>

      {/* ── New: the AI Project Planner ────────────────────────── */}
      <div className="bg-dr-base px-4 sm:px-6 pb-4">
        <div className="mx-auto max-w-5xl">
          <div className="card-dr flex flex-wrap items-center justify-between gap-4 px-5 py-5">
            <div className="min-w-0 max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">New: AI Project Planner</p>
              <h2 className="mt-1 text-base font-semibold text-slate-100">From an idea to a plan with names and dates</h2>
              <p className="mt-1 text-sm text-slate-400">
                Describe your project and who can help, with the hours they have. The AI drafts the areas and tasks, and new.vote
                schedules them around everyone’s time and what has to come first. You check it, then it becomes a project your group can run.
              </p>
            </div>
            <Link href="/features#projects" className="whitespace-nowrap rounded-lg border border-blue-700/50 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-blue-500/10">See how it works</Link>
          </div>
        </div>
      </div>

      {/* ── Content sections ──────────────────────────────────── */}
      <div className="bg-dr-base px-4 sm:px-6 pb-16 space-y-4">
        <div className="mx-auto max-w-5xl space-y-4">

          {/* Debate Topics */}
          <div className="card-dr overflow-hidden">
            <button
              onClick={() => setSubjectsOpen(o => !o)}
              className="group flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-blue-500/5"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-200 group-hover:text-blue-300 transition-colors">
                  Topics
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Find Societies by subject area</p>
              </div>
              <svg
                className={`h-5 w-5 text-slate-500 transition-transform duration-200 ${subjectsOpen ? 'rotate-180' : ''}`}
                fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="m19 9-7 7-7-7" />
              </svg>
            </button>

            {subjectsOpen && (
              <div className="border-t border-blue-900/15 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {SUBJECT_AREAS.map((s, i) => (
                  <button
                    key={s.slug}
                    type="button"
                    onClick={() => setBrowsing({ topic: s.slug })}
                    className={`flex items-center gap-3 px-5 py-3 text-left text-sm text-slate-300 transition-colors hover:bg-blue-500/5 hover:text-blue-300 ${i % 3 !== 2 ? 'sm:border-r border-blue-900/10' : ''} border-b border-blue-900/10`}
                  >
                    <span className="text-xl leading-none">{s.emoji}</span>
                    <span className="flex-1">{s.label}{topicCounts && <span className="text-slate-500"> ({topicCounts[s.slug] ?? 0})</span>}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* ── What new.vote is for ───────────────────────────────── */}
      <OnlyHere />
      <UseCases />
      <ThreeSteps />
      <ToolkitStrip />

      {/* ── Blog strip ────────────────────────────────────────── */}
      <div className="bg-dr-base px-4 sm:px-6 py-12">
        <div className="mx-auto max-w-5xl">
          <div className="card-dr px-5 py-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-200">From the Newsletter</h2>
                <p className="text-xs text-slate-500 mt-0.5">Thoughts on structured debate and building in public</p>
              </div>
              <Link href="/blog" className="text-xs text-blue-500 hover:text-blue-400 transition-colors">
                All posts →
              </Link>
            </div>
            <div className="min-h-[4.5rem] rounded-lg border border-blue-900/15 bg-dr-base/60 px-5 py-4 flex items-start justify-between gap-4">
              {newsCard && (
                <>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-200 mb-1">{newsCard.title}</p>
                    {newsCard.summary && <p className="text-xs text-slate-500 leading-relaxed">{newsCard.summary}</p>}
                  </div>
                  <Link
                    href={newsCard.href}
                    className="flex-shrink-0 rounded-lg border border-blue-700/40 px-3 py-1.5 text-xs font-medium text-blue-400 hover:bg-blue-500/10 transition-colors"
                  >
                    Read
                  </Link>
                </>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-4 text-center">
              <Link href="/blog" className="text-blue-500 hover:text-blue-400 underline underline-offset-2 transition-colors">
                Subscribe to get new articles by email
              </Link>
            </p>
          </div>
        </div>
      </div>

      <ClosingCta />
    </div>
  );
}

// One Society as a tile: its name (to its About page), what it's for, and the way in
function SocietyTile({ s, entering, onEnter, chamber }: { s: SocietyCard; entering: boolean; onEnter: () => void; chamber?: boolean }) {
  return (
    <li className="card-dr flex flex-col gap-2 p-4">
      <Link href={`/society/${s.slug || s.id}/about`} className="text-sm font-semibold text-slate-100 hover:text-blue-300 hover:underline underline-offset-4 decoration-blue-400/50">
        {s.name}
      </Link>
      {(s.visibility !== 'public' || s.topics.length > 0) && (
        <span className="flex flex-wrap gap-1.5"><PrivacyBadge s={s} />{s.topics.map(t => <TopicLozenge key={t} topic={t} />)}</span>
      )}
      {s.description && <p className="line-clamp-3 text-xs leading-relaxed text-slate-500">{s.description}</p>}
      <CardStats s={s} />
      <AreaLabel area={s.area} />
      <div className="mt-auto flex flex-col gap-2 pt-2">
        <button onClick={onEnter} disabled={entering}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors">
          {entering ? 'Entering…' : `${s.name} house →`}
        </button>
        {chamber && (
          <Link href={`/society/${s.slug || s.id}`} className="rounded-lg border border-blue-700/40 px-3 py-1.5 text-center text-xs font-medium text-blue-400 hover:bg-blue-500/10 transition-colors">
            Debate Chamber
          </Link>
        )}
      </div>
    </li>
  );
}
