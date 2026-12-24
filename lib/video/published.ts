// Video Studio: a published video, by its link (/v/<token>). Server-only.
import pool from '@/lib/db';
import type { SessionPayload } from '@/lib/auth';

export type PublishedVideo = {
  projectId: string; versionId: string; title: string; debateId: string; societyId: number; societyName: string; societySlug: string | null;
  visibility: 'public' | 'members'; publishedAt: string; seconds: number | null; capturedAt: string; canWatch: boolean;
  narrator: string;              // "Narrated by an AI voice", or who presents it
};

/** The published video behind a link, if it's still published and Video Studio is still on (null otherwise). */
export async function publishedVideo(token: string, session: SessionPayload | null): Promise<PublishedVideo | null> {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(token)) return null;
  const { rows: [r] } = await pool.query(
    `SELECT p.id, p.published_version, p.title, p.debate_id, p.customer_id, p.visibility, p.published_at,
            c.name AS society_name, c.subdomain AS society_slug, a.seconds, s.captured_at,
            v.manifest->'settings'->>'narration' AS narration, v.manifest->'settings'->>'presenter' AS presenter,
            EXISTS (SELECT 1 FROM customer_members m WHERE m.customer_id = c.id AND m.user_id::text = $2)
              OR EXISTS (SELECT 1 FROM customer_roles r WHERE r.tenant_id = c.id AND r.user_id::text = $2 AND r.role = 'customer_admin') AS member
     FROM video_projects p
     JOIN customers c ON c.id = p.customer_id
     JOIN video_versions v ON v.id = p.published_version
     JOIN video_snapshots s ON s.id = v.snapshot_id
     LEFT JOIN video_assets a ON a.version_id = v.id AND a.kind = 'video'
     WHERE p.share_token = $1 AND p.published_version IS NOT NULL
       AND 'videos' = ANY(c.enabled_extensions) AND c.status IS DISTINCT FROM 'closed' AND c.suspended_at IS NULL`,
    [token, session?.sub ?? '']);
  if (!r) return null;
  return {
    projectId: r.id, versionId: r.published_version, title: r.title, debateId: r.debate_id, societyId: r.customer_id,
    societyName: r.society_name, societySlug: r.society_slug, visibility: r.visibility, publishedAt: r.published_at,
    seconds: r.seconds, capturedAt: r.captured_at, canWatch: r.visibility === 'public' || !!r.member,
    narrator: r.narration === 'recorded' ? (r.presenter ? `Presented by ${r.presenter}` : 'Narrated by a member of the Society') : 'Narrated by an AI voice',
  };
}
