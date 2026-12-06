// How someone joined a Society (customer_members.joined_via), and how to say it.
// Shared by server and browser.

export type JoinedVia = 'founded' | 'direct' | 'request' | 'invite_link' | 'guest_invite' | 'sys_admin';

export const JOINED_VIA_LABEL: Record<JoinedVia, string> = {
  founded: 'Created the Society',
  direct: 'Signup',
  request: 'Join request',
  invite_link: 'Invitation (invite link)',
  guest_invite: 'Invitation (personal)',
  sys_admin: 'Added by new.vote',
};

/** For showing: what's recorded, or that it isn't (members from before it was recorded). An invite
 *  link's label, when there is one, says which link: "Invitation (invite link: John Beaton)". */
export const joinedViaLabel = (v: string | null | undefined, inviteLabel?: string | null) =>
  v === 'invite_link' && inviteLabel ? `Invitation (invite link: ${inviteLabel})`
  : (v && JOINED_VIA_LABEL[v as JoinedVia]) || 'Not recorded';
