import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';

const PLATFORM_DOMAINS = (process.env.PLATFORM_DOMAINS ?? 'localhost').split(',').map(d => d.trim().toLowerCase());

function parseSubdomain(host: string): string | null {
  const h = host.split(':')[0].toLowerCase();
  for (const domain of PLATFORM_DOMAINS) {
    if (h === domain) return null;
    if (h.endsWith('.' + domain)) {
      return h.slice(0, -(domain.length + 1));
    }
  }
  return null;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // www.new.vote is not a Society: send it to the bare domain, keeping the path
  const rawHost = (req.headers.get('host') ?? '').split(':')[0].toLowerCase();
  if (rawHost.startsWith('www.') && PLATFORM_DOMAINS.includes(rawHost.slice(4))) {
    return NextResponse.redirect(`https://${rawHost.slice(4)}${pathname}${req.nextUrl.search}`, 301);
  }
  const token = req.cookies.get('dr_session')?.value;

  // ── Auth guards ──────────────────────────────────────────────────────────────
  const TENANT_ID = process.env.TENANT_ID ? parseInt(process.env.TENANT_ID, 10) : null;

  if (pathname.startsWith('/admin') || pathname.startsWith('/scotparl/admin')) {
    if (!token) return NextResponse.redirect(new URL('/login?next=' + pathname, req.url));
    const session = await verifyToken(token);
    if (!session) return NextResponse.redirect(new URL('/login?next=' + pathname, req.url));
    const isSysAdmin = session.isSysAdmin;
    const isCustomerAdmin = TENANT_ID !== null && (session.customerAdminTenants ?? []).includes(TENANT_ID);
    const isTopicOwner    = TENANT_ID !== null && (session.topicOwnerTenants    ?? []).includes(TENANT_ID);
    // /admin (platform dashboard) → SysAdmin only
    // /scotparl/admin (customer panel) → SysAdmin, CustomerAdmin, or TopicOwner for this tenant
    if (pathname.startsWith('/admin') && !isSysAdmin) {
      return NextResponse.redirect(new URL('/', req.url));
    }
    if (pathname.startsWith('/scotparl/admin') && !isSysAdmin && !isCustomerAdmin && !isTopicOwner) {
      return NextResponse.redirect(new URL('/', req.url));
    }
  }

  // The Scottish Parliament section (bills, debates, proposals, principles, its admin
  // panel and its API) is out of use: Sys Admin only, and "not found" for everyone
  // else. /scotparl itself is the signed-in overview of a person's Societies and stays.
  const scotparlHidden = async (path: string) =>
    (path.startsWith('/scotparl/') || path.startsWith('/api/scotparl')) && !(token && (await verifyToken(token))?.isSysAdmin);
  const notFound = (path: string) => path.startsWith('/api/')
    ? NextResponse.json({ error: 'Not found' }, { status: 404 })
    : NextResponse.rewrite(new URL('/not-found-page', req.url));   // no such route: the site's 404 page
  if (await scotparlHidden(pathname)) return notFound(pathname);

  if (pathname.startsWith('/api/admin')) {
    if (!token) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
    const session = await verifyToken(token);
    if (!session?.isSysAdmin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // ── Subdomain detection ──────────────────────────────────────────────────────
  const host = req.headers.get('host') ?? '';
  const subdomain = parseSubdomain(host);

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-customer-subdomain', subdomain ?? '');

  // Rewrite customer subdomain paths to /scotparl/* prefix
  if (subdomain) {
    if (
      pathname !== '/' &&
      !pathname.startsWith('/api') &&
      !pathname.startsWith('/_next') &&
      !pathname.startsWith('/scotparl') &&
      !pathname.startsWith('/chamber') &&
      !pathname.startsWith('/login') &&
      !pathname.startsWith('/register') &&
      !pathname.startsWith('/pricing') &&
      !pathname.startsWith('/profile') &&
      !pathname.startsWith('/dashboard') &&
      !pathname.startsWith('/admin') &&
      !pathname.startsWith('/sso') &&
      !pathname.startsWith('/key') &&
      !pathname.startsWith('/join') &&
      !pathname.startsWith('/poll/') &&
      !pathname.startsWith('/s/') &&
      !pathname.startsWith('/society/')
    ) {
      const url = req.nextUrl.clone();
      url.pathname = `/scotparl${pathname}`;
      if (await scotparlHidden(url.pathname)) return notFound(url.pathname);
      return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    }
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|.*\\.svg|.*\\.png|.*\\.jpg|.*\\.ico).*)'],
};
