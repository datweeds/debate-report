import type { NextConfig } from "next";

// Browser security headers for every page and API response.
// Meet connects to the LiveKit server, so its address is allowed for connections.
const livekit = (() => {
  try { const u = new URL(process.env.LIVEKIT_URL ?? ''); return `wss://${u.host} https://${u.host}`; } catch { return ''; }
})();
// Next.js puts small inline scripts in every page, so scripts allow 'unsafe-inline';
// everything else is limited to this site.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${livekit}`.trim(),
  "media-src 'self' data: blob:",
  "worker-src 'self' blob:",
  // The face check provider's page (k-ID), embedded on the Confirm your age page
  "frame-src 'self' blob: https://*.k-id.com",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
  "report-uri /api/csp-report",
].join('; ');
// Report-only while we check nothing is blocked; then switched to enforcing
const CSP_HEADER = process.env.CSP_ENFORCE === '1' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';

const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self "https://family.k-id.com" "https://family.test.k-id.com"), microphone=(self), display-capture=(self), fullscreen=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: CSP_HEADER, value: CSP },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The Events table's Excel download uses exceljs's own browser build. On the server,
  // load exceljs from node_modules at run time instead of bundling it: its zip reader
  // (unzipper) refers to optional libraries the site doesn't have.
  serverExternalPackages: ['exceljs'],
  async headers() {
    return [
      { source: '/:path((?!v/[^/]+/embed$).*)', headers: SECURITY_HEADERS },
      // A published video's player, for embedding on other websites (public links only)
      { source: '/v/:token/embed', headers: [
        ...SECURITY_HEADERS.filter(h => h.key !== 'X-Frame-Options' && h.key !== CSP_HEADER && h.key !== 'Cross-Origin-Opener-Policy'),
        { key: CSP_HEADER, value: CSP.replace("frame-ancestors 'self'", 'frame-ancestors *') },
      ] },
    ];
  },
  experimental: {
    // Requests pass through proxy.ts, which by default buffers at most 10 MB.
    // Society documents can be up to 90 MB (Network plan), plus form overhead.
    // Cloudflare's own limit is 100 MB a request.
    proxyClientMaxBodySize: 100 * 1024 * 1024,
  },
};

export default nextConfig;
