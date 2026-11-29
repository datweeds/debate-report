// Society Discussions: who may read, post and moderate. Server-only.

import { NextResponse } from 'next/server';
import type { SessionPayload } from './auth';
import { getSocietyAccess, societyContentAccess, type SocietyContentAccess } from './societies';

// The emoji people can react with (and pick from when writing).
export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '👏', '🎉', '🤔', '✅'];

// Same rules as every Society content area (see societyContentAccess), except
// that reading discussions is for members only, apart from those a Society Admin
// has marked Public (a.publicOnly: the viewer sees only those).
export type DiscussionAccess = SocietyContentAccess;
export const discussionAccess = societyContentAccess;

/** The answer for non-members: what to show instead, and how to join. */
export async function membersOnly(societyId: number, session: SessionPayload | null) {
  return NextResponse.json({
    error: 'Become a member to view discussions', membersOnly: true, ...await membersOnlyInfo(societyId, session),
  }, { status: 403 });
}

/** How a non-member joins: shown above the Public discussions they can read. */
export async function membersOnlyInfo(societyId: number, session: SessionPayload | null) {
  const access = await getSocietyAccess(session, societyId);
  return { visibility: access?.visibility ?? 'public', pending: access?.pendingRequest ?? false };
}

export const UUID_RE = /^[0-9a-f-]{36}$/i;
