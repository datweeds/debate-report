// Explicit consent to processing political opinions and beliefs (UK GDPR Article 9(2)(a)):
// what members post and how they vote may reveal them. Asked at sign-up and, once, of
// existing members (components/ConsentGate.tsx). Browser-safe.
export const SENSITIVE_CONSENT =
  'What I post and how I vote may show my political opinions or other beliefs. I agree to new.vote storing and showing this, as the Privacy Policy explains.';

// Pages that stay open without consent, so people can read what they're agreeing
// to, or download their data and delete their account instead
export const CONSENT_FREE_PATHS = ['/privacy', '/terms', '/young-people', '/my-data', '/login', '/register', '/contact', '/security', '/service', '/guides'];
