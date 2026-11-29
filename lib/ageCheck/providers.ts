// Face-check providers (age estimation on the member's device). Pluggable: each
// provider is an adapter with the same shape, and a Sys Admin chooses one in
// Admin → Privacy → Age checks. Requirements for any real provider (see the proposal):
//   - estimation and liveness run on the device; no image ever leaves it
//   - every call goes through our server (relayBase), never straight to the provider
//   - the provider returns a result it has signed, which we verify here
//   - no account id, email or device id is ever sent: only a one-time token
// To add one: implement FaceProvider below, register it in PROVIDERS, put its
// secrets in .env.local (never in the database), and test it in test mode.
// Server-only.

export type FaceSession = {
  ref: string;                               // the provider's one-time session token
  client: Record<string, unknown>;           // what the browser needs to start the SDK (no secrets)
};
export type FaceResult = { estimatedAge: number; live: boolean };

export interface FaceProvider {
  id: string;
  label: string;
  /** Configured: its secrets are present. */
  ready(): boolean;
  /** Base URL that /api/age-check/relay forwards the SDK's calls to (none: no relay). */
  relayBase?: string;
  /** Start a check with the provider: one-time token, no account id. */
  start(): Promise<FaceSession>;
  /** Verify the provider's signed result for this session; throw if it isn't genuine. */
  result(session: FaceSession, payload: unknown): Promise<FaceResult>;
}

// Test provider: for trying the flow before a real provider is chosen. It makes
// no check at all (the tester types an age), so it only works for Sys Admins.
const test: FaceProvider = {
  id: 'test',
  label: 'Test (no real check; Sys Admins only)',
  ready: () => true,
  start: async () => ({ ref: crypto.randomUUID(), client: { kind: 'test' } }),
  result: async (_s, payload) => {
    const age = Number((payload as { age?: unknown })?.age);
    if (!Number.isFinite(age) || age < 5 || age > 100) throw new Error('Enter an age for the test');
    return { estimatedAge: age, live: true };
  },
};

// k-ID (k-id.com) facial age estimation. Set the product to ON-DEVICE estimation in
// k-ID's Compliance Studio (Assurance and Verification): the image then never leaves the
// member's device. The check runs in k-ID's own page, embedded on ours (not through our
// relay); we send it no name, email or account id. The result is fetched from k-ID's
// server with our secret key, so a tampered browser can't fake a pass.
//   .env.local: KID_API_KEY=…   KID_ENV=test|live (default test)
//               KID_JURISDICTION=GB (default)   KID_CRITERIA={"ageCategory":"ADULT"} (default)
const kidBase = () => process.env.KID_ENV === 'live' ? 'https://game-api.k-id.com/api/v1' : 'https://game-api.test.k-id.com/api/v1';
const kidHeaders = () => ({ Authorization: `Bearer ${process.env.KID_API_KEY}`, 'Content-Type': 'application/json' });
const kid: FaceProvider = {
  id: 'kid',
  label: 'k-ID (face check on the device)',
  ready: () => !!process.env.KID_API_KEY,
  start: async () => {
    let criteria: unknown = { ageCategory: 'ADULT' };
    try { if (process.env.KID_CRITERIA) criteria = JSON.parse(process.env.KID_CRITERIA); } catch { /* keep the default */ }
    const r = await fetch(`${kidBase()}/age-verification/perform-facial-age-estimation`, {
      method: 'POST', headers: kidHeaders(), signal: AbortSignal.timeout(15000),
      // No subject: k-ID gets no name, email or account id from us
      body: JSON.stringify({ jurisdiction: process.env.KID_JURISDICTION ?? 'GB', criteria, options: { locale: 'en-GB' } }),
    });
    if (!r.ok) throw new Error(`k-ID start failed: ${r.status}`);
    const d = await r.json() as { id: string; url: string };
    if (!d?.id || !/^https:\/\/[a-z0-9.-]+\.k-id\.com\//.test(d.url ?? '')) throw new Error('k-ID returned an unexpected page');
    return { ref: d.id, client: { kind: 'iframe', url: d.url, origin: '.k-id.com', doneEvent: 'Verification.Result' } };
  },
  result: async (session) => {
    // Authoritative: k-ID's server, with our key (the page's own message is only a hint)
    const r = await fetch(`${kidBase()}/age-verification/get-status?id=${encodeURIComponent(session.ref)}`, { headers: kidHeaders(), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`k-ID status failed: ${r.status}`);
    const d = await r.json() as { id: string; status: string; method?: string; provider?: string; ageCategory?: string; age?: { low?: number; high?: number }; failureReason?: string };
    if (d.id !== session.ref) throw new Error('k-ID answered for another check');
    if (d.status === 'PENDING' || d.status === 'IN_PROGRESS') throw new Error('The check isn’t finished yet');
    if (d.failureReason === 'fraudulent-activity-detected') return { estimatedAge: 0, live: false };
    // The low end of the estimated range, so the estimate never flatters
    const low = typeof d.age?.low === 'number' ? d.age.low : d.status === 'PASS' && d.ageCategory === 'adult' ? 18 : 0;
    console.log(`[age-check] k-ID ${d.status} method=${d.method} provider=${d.provider} category=${d.ageCategory} low=${low}`);
    return { estimatedAge: low, live: true };
  },
};

export const PROVIDERS: FaceProvider[] = [kid, test];
export const providerById = (id: string) => PROVIDERS.find(p => p.id === id) ?? null;
