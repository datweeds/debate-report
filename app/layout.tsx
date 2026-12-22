import type { Metadata } from 'next';
import SuspendedAlert from '@/components/SuspendedAlert';
import ConsentGate from '@/components/ConsentGate';
import AgeCheckBanner from '@/components/AgeCheckBanner';
import { Inter } from 'next/font/google';
import './globals.css';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { ThemeProvider } from '@/components/ThemeProvider';
import { AuthProvider } from '@/components/AuthProvider';
import SiteBack from '@/components/SiteBack';
import TopTips from '@/components/tips/TopTips';
import PageViews from '@/components/analytics/PageViews';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sans',
});

// How search engines should see new.vote: a democratic decision-making and organising platform
// for groups (alongside the likes of Loomio and Decidim), not a general content-management suite.
const SITE_DESCRIPTION = 'Group decision-making, done democratically: ranked-choice and secret-ballot polls, structured debate, discussions, documents and events. Private, ad-free, free to start.';
const KEYWORDS = [
  'e-democracy', 'democratic decision-making', 'organisational democracy', 'group decision-making', 'governance',
  'voting', 'online voting', 'secret ballot', 'polls', 'ranked-choice voting', 'debate', 'structured debate', 'argument mapping',
  'community organising', 'collaboration', 'discussion forum', 'end-to-end encryption', 'privacy', 'project management', 'video conferencing',
];
// Structured data: who makes new.vote, and what it is
const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization', '@id': 'https://new.vote/#organization', name: 'new.vote', url: 'https://new.vote',
      logo: 'https://new.vote/apple-touch-icon.png', sameAs: ['https://x.com/new_vote_now'],
      parentOrganization: { '@type': 'Organization', name: 'Debate Report Limited' },
    },
    {
      '@type': 'WebApplication', '@id': 'https://new.vote/#app', name: 'new.vote', url: 'https://new.vote',
      applicationCategory: 'BusinessApplication', applicationSubCategory: 'Democratic decision-making and e-democracy',
      operatingSystem: 'Any (web browser)', description: SITE_DESCRIPTION, keywords: KEYWORDS.join(', '),
      featureList: ['Secret-ballot and ranked-choice polls', 'Structured debate and argument mapping', 'Discussions', 'Documents', 'Events and calendar',
        'Video calls', 'Projects and tasks', 'End-to-end encryption', 'No ads or tracking'],
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP', description: 'The Pod plan is free' },
      publisher: { '@id': 'https://new.vote/#organization' },
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL('https://new.vote'),
  // Each page names its own address on new.vote (no query string) as the one to index,
  // so copies under other hosts or with ?parameters aren't treated as duplicates
  alternates: { canonical: './' },
  title: {
    default: 'new.vote — Democratic decision-making for your organisation',
    template: '%s | new.vote',
  },
  description: SITE_DESCRIPTION,
  keywords: KEYWORDS,
  applicationName: 'new.vote',
  category: 'Democratic decision-making',
  icons: { icon: '/favicon.svg', apple: '/apple-touch-icon.png' },
  // Installable as an app (needed for notifications on iPhone and iPad)
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'new.vote', statusBarStyle: 'black-translucent' },
  openGraph: {
    title: 'new.vote — Democratic decision-making for your organisation',
    description: SITE_DESCRIPTION,
    siteName: 'new.vote',
    url: 'https://new.vote',
    type: 'website',
    locale: 'en_GB',
    images: [{ url: '/og-image.jpg', width: 1200, height: 630, alt: 'A group of people sitting in a circle on the grass, talking' }],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/og-image.jpg'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* Set theme before React hydrates to avoid flash */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
        {/* Service worker: notifications only (it caches nothing) */}
        <script dangerouslySetInnerHTML={{ __html: `if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}` }} />
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem('dr_theme');document.documentElement.setAttribute('data-theme',t==='light'?'light':'dark');if(localStorage.getItem('dr_menu_pinned')==='1')document.documentElement.setAttribute('data-menu-pinned','');}catch(e){}` }} />
      </head>
      <body className="min-h-screen flex flex-col antialiased bg-dr-base">
        <ThemeProvider>
          <AuthProvider>
            <Header />
            <main className="dr-pin-main flex-1 pt-16 pb-14 sm:pb-0"><SuspendedAlert /><ConsentGate /><AgeCheckBanner /><SiteBack />{children}</main>
            <Footer />
            <TopTips />
            <PageViews />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
