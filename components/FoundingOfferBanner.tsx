'use client';

import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { FOUNDING_OFFER_DEADLINE, foundingOfferOpen } from '@/lib/foundingOffer';

// The Founding members offer, on the home page (full) and the Register page (compact).
// Disappears by itself once the offer has closed.
export default function FoundingOfferBanner({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  if (!foundingOfferOpen()) return null;

  if (compact) {
    return (
      <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
        <p className="font-semibold"><span aria-hidden>🎉 </span>Founding members offer</p>
        <p className="mt-1 text-emerald-200/90">
          Create your account by {FOUNDING_OFFER_DEADLINE} and get the <strong>Network plan free, for life</strong>. No card needed.{' '}
          <Link href="/pricing" className="underline underline-offset-2 hover:text-white">What’s included</Link>
        </p>
      </div>
    );
  }

  return (
    <section aria-labelledby="founding-offer-h" className="mx-auto mt-10 max-w-3xl rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-6 py-6 text-left">
      <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">Founding members offer · until {FOUNDING_OFFER_DEADLINE}</p>
      <h2 id="founding-offer-h" className="mt-2 text-xl font-bold text-slate-100 sm:text-2xl">Join now, and our top plan is yours free, for life</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">
        Everyone who creates an account by {FOUNDING_OFFER_DEADLINE} gets the <strong className="text-slate-100">Network plan</strong> at
        no cost, for as long as their account is open: up to 25 Societies, 15 GB of storage, longer and larger video calls, formal ballots
        for AGMs and elections, voting codes for people without an account, and new.vote’s AI features. No card, no catch.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {user ? (
          <p className="text-sm font-semibold text-emerald-200">You’re a founding member: your account already has it.</p>
        ) : (
          <Link href="/register" className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-emerald-400">Create your free account</Link>
        )}
        <Link href="/pricing" className="text-sm text-emerald-200 underline underline-offset-2 hover:text-white">See what’s included</Link>
        <Link href="/terms#plans" className="text-xs text-slate-400 underline underline-offset-2 hover:text-slate-200">Terms</Link>
      </div>
    </section>
  );
}
