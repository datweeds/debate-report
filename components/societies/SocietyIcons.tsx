// A private Society's padlock and an owner's key, drawn in the text colour so each
// place can colour them: light blue in the left menu, yellow everywhere else.
export function LockIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path strokeLinecap="round" d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}
export function GlobeIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" d="M3 12h18M12 3c2.5 2.6 3.75 5.6 3.75 9S14.5 18.4 12 21M12 3C9.5 5.6 8.25 8.6 8.25 12S9.5 18.4 12 21" />
    </svg>
  );
}
export function EyeIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  );
}
export function EyeSlashIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
    </svg>
  );
}

// Hover text for each icon in a Society's badge: one for its content, one for whether it can be found
export const VISIBILITY_EXPLAINED = {
  globe: 'Public Society: signed-in people can read its content; people who aren’t signed in see only items marked Public. Discussions are for members.',
  padlock: 'Private Society: only members can see its content, which is stored encrypted.',
  eye: 'Listed: people can find this Society and ask to join.',
  eyeClosed: 'Hidden: only members know this Society exists. Joining is by invitation only.',
} as const;

/** A Society's visibility after its name. First icon, its content: a green globe (public) or a gold
 *  padlock (private). Second, whether others can find it: a blue open eye (listed) or closed eye
 *  (hidden, invitation only). Each icon has its own hover text. */
export function VisibilityBadge({ visibility, className = 'h-4 w-4' }: { visibility?: string; className?: string }) {
  if (visibility !== 'public' && visibility !== 'apply' && visibility !== 'invite') return null;
  const label = visibility === 'public' ? 'Public Society' : visibility === 'apply' ? 'Private Society: apply to join' : 'Private Society: invitation only';
  return (
    <span role="img" aria-label={label} className="inline-flex flex-shrink-0 cursor-help items-center gap-0.5">
      {visibility === 'public'
        ? <span className="text-emerald-300" title={VISIBILITY_EXPLAINED.globe}><GlobeIcon className={className} /></span>
        : <span className="text-amber-400" title={VISIBILITY_EXPLAINED.padlock}><LockIcon className={className} /></span>}
      {visibility === 'invite'
        ? <span className="text-sky-400" title={VISIBILITY_EXPLAINED.eyeClosed}><EyeSlashIcon className={className} /></span>
        : <span className="text-sky-400" title={VISIBILITY_EXPLAINED.eye}><EyeIcon className={className} /></span>}
    </span>
  );
}
export function KeyIcon({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.7 12.3 20 3m-3 3 2.5 2.5M14.5 8.5 17 11" />
    </svg>
  );
}
