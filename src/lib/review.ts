import 'server-only';

import type { z } from 'zod';

import { generateReviewToken, hashTokenValue } from './auth';
import { db } from './db';
import { getBrandConfig } from './env';
import {
  buildPageUrl,
  type CommentAnchor,
  type CommentAuthorKind,
  type commentCreateSchema,
  type CommentReply,
  type CommentScope,
  type CommentStatus,
  type CommentThread,
  type guestCommentCreateSchema,
  type inlineSaveSchema,
  injectTracker,
  type PageKind,
  type ReviewContext,
  type reviewLinkCreateSchema,
  type ReviewLinkRow,
  stripReviewArtifacts,
} from './schemas';

function toIso(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

type RawCommentRow = {
  id: string;
  slug: string;
  parent_id: string | null;
  scope: CommentScope;
  anchor: CommentAnchor | null;
  body: string;
  author_kind: CommentAuthorKind;
  author_name: string;
  status: CommentStatus;
  resolved_at: Date | null;
  resolved_by_name: string | null;
  resolution_note: string | null;
  created_at: Date;
  updated_at: Date;
};

function groupCommentThreads(rows: readonly RawCommentRow[]): CommentThread[] {
  const roots: CommentThread[] = [];
  const byId = new Map<string, CommentThread>();

  for (const r of rows) {
    if (!r.parent_id) {
      const thread: CommentThread = {
        id: r.id,
        slug: r.slug,
        scope: r.scope,
        anchor: (r.anchor && typeof r.anchor === 'object' ? r.anchor : {}) as CommentAnchor,
        body: r.body,
        authorKind: r.author_kind,
        authorName: r.author_name,
        status: r.status,
        resolvedAt: toIso(r.resolved_at),
        resolvedByName: r.resolved_by_name,
        resolutionNote: r.resolution_note,
        createdAt: toIso(r.created_at)!,
        updatedAt: toIso(r.updated_at)!,
        replies: [],
      };
      roots.push(thread);
      byId.set(r.id, thread);
    }
  }

  for (const r of rows) {
    if (r.parent_id) {
      const parent = byId.get(r.parent_id);
      if (parent) {
        const reply: CommentReply = {
          id: r.id,
          parentId: r.parent_id,
          body: r.body,
          authorKind: r.author_kind,
          authorName: r.author_name,
          createdAt: toIso(r.created_at)!,
        };
        parent.replies.push(reply);
      }
    }
  }

  return roots;
}

export async function listCommentsForSlug(slug: string): Promise<CommentThread[]> {
  const sql = await db();
  const rows = await sql<RawCommentRow[]>`
    select
      id, slug, parent_id, scope, anchor, body,
      author_kind, author_name, status, resolved_at,
      resolved_by_name, resolution_note, created_at, updated_at
    from dp_comment
    where lower(slug) = lower(${slug})
      and archived_at is null
    order by created_at asc
  `;
  return groupCommentThreads(rows);
}

export async function listActiveReviewLinks(slug: string): Promise<ReviewLinkRow[]> {
  const sql = await db();
  const rows = await sql<
    {
      id: string;
      slug: string;
      label: string;
      allow_edit: boolean;
      expires_at: Date;
      revoked_at: Date | null;
      created_at: Date;
    }[]
  >`
    select id, slug, label, allow_edit, expires_at, revoked_at, created_at
    from dp_review_link
    where lower(slug) = lower(${slug})
      and revoked_at is null
      and expires_at > now()
    order by created_at desc
    limit 30
  `;
  return rows.map((l) => ({
    id: l.id,
    slug: l.slug,
    label: l.label,
    allowEdit: l.allow_edit,
    expiresAt: toIso(l.expires_at)!,
    revokedAt: toIso(l.revoked_at),
    createdAt: toIso(l.created_at)!,
  }));
}

export async function getAdminReviewContext(slug: string, origin: string): Promise<ReviewContext | null> {
  const sql = await db();
  const brand = getBrandConfig();
  const [page] = await sql<{ slug: string; title: string; kind: PageKind; updated_at: Date }[]>`
    select slug, title, kind, updated_at
    from dp_page
    where lower(slug) = lower(${slug})
      and archived_at is null
    limit 1
  `;
  if (!page) return null;

  const [comments, shareLinks] = await Promise.all([
    listCommentsForSlug(page.slug),
    listActiveReviewLinks(page.slug),
  ]);

  return {
    slug: page.slug,
    title: page.title,
    kind: page.kind,
    iframeUrl: `/p/${page.slug}?review=1`,
    publicUrl: buildPageUrl(origin, page.slug),
    updatedAt: toIso(page.updated_at)!,
    viewerMode: 'admin',
    viewerName: brand.adminName,
    canComment: true,
    canResolve: true,
    canArchive: true,
    canEditHtml: true,
    canShare: true,
    comments,
    shareLinks,
  };
}

export type VerifiedReviewLink = {
  id: string;
  slug: string;
  label: string;
  allowEdit: boolean;
  expiresAt: string;
};

export async function verifyGuestReviewToken(rawToken: string): Promise<VerifiedReviewLink | null> {
  const trimmed = rawToken.trim();
  if (trimmed.length < 16 || trimmed.length > 128) return null;
  const sql = await db();
  const hash = hashTokenValue(trimmed);
  const [row] = await sql<{ id: string; slug: string; label: string; allow_edit: boolean; expires_at: Date }[]>`
    select id, slug, label, allow_edit, expires_at
    from dp_review_link
    where token_hash = ${hash}
      and revoked_at is null
      and expires_at > now()
    limit 1
  `;
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    label: row.label,
    allowEdit: row.allow_edit,
    expiresAt: toIso(row.expires_at)!,
  };
}

export async function getGuestReviewContext(rawToken: string, origin: string): Promise<ReviewContext | null> {
  const link = await verifyGuestReviewToken(rawToken);
  if (!link) return null;

  const sql = await db();
  const [page] = await sql<{ slug: string; title: string; kind: PageKind; updated_at: Date }[]>`
    select slug, title, kind, updated_at
    from dp_page
    where lower(slug) = lower(${link.slug})
      and archived_at is null
    limit 1
  `;
  if (!page) return null;

  const comments = await listCommentsForSlug(page.slug);

  return {
    slug: page.slug,
    title: page.title,
    kind: page.kind,
    iframeUrl: `/p/${page.slug}?review=1`,
    publicUrl: buildPageUrl(origin, page.slug),
    updatedAt: toIso(page.updated_at)!,
    viewerMode: 'guest',
    viewerName: null,
    canComment: true,
    canResolve: true,
    canArchive: false,
    canEditHtml: link.allowEdit,
    canShare: false,
    shareLabel: link.label,
    shareExpiresAt: link.expiresAt,
    comments,
    shareLinks: [],
  };
}

export async function createComment(
  slug: string,
  input: z.infer<typeof commentCreateSchema> | z.infer<typeof guestCommentCreateSchema>,
  authorKind: CommentAuthorKind,
): Promise<{ id: string; comments: CommentThread[] }> {
  const sql = await db();
  const brand = getBrandConfig();
  const authorName = input.authorName?.trim() || (authorKind === 'admin' ? brand.adminName : 'Khách hàng');

  if (input.parentId) {
    const [parent] = await sql<{ id: string }[]>`
      select id from dp_comment
      where id = ${input.parentId}::uuid
        and lower(slug) = lower(${slug})
        and parent_id is null
        and archived_at is null
      limit 1
    `;
    if (!parent) throw new Error('Không tìm thấy góp ý gốc để phản hồi.');
  }

  const [created] = await sql<{ id: string }[]>`
    insert into dp_comment (slug, parent_id, scope, anchor, body, author_kind, author_name)
    values (
      ${slug},
      ${input.parentId ?? null},
      ${input.scope},
      ${sql.json((input.anchor ?? {}) as never)},
      ${input.body.trim()},
      ${authorKind},
      ${authorName}
    )
    returning id
  `;

  const comments = await listCommentsForSlug(slug);
  return { id: created.id, comments };
}

export async function resolveComment(
  slug: string,
  commentId: string,
  resolved: boolean,
  actorName?: string,
  resolutionNote?: string,
): Promise<CommentThread[]> {
  const sql = await db();
  const brand = getBrandConfig();
  const resolvedBy = resolved ? actorName?.trim() || brand.adminName : null;
  const note = resolved ? resolutionNote?.trim() || null : null;

  await sql`
    update dp_comment
    set status = ${resolved ? 'resolved' : 'open'},
        resolved_at = ${resolved ? sql`now()` : null},
        resolved_by_name = ${resolvedBy},
        resolution_note = ${note},
        updated_at = now()
    where id = ${commentId}::uuid
      and lower(slug) = lower(${slug})
      and parent_id is null
      and archived_at is null
  `;

  return listCommentsForSlug(slug);
}

export async function archiveComment(slug: string, commentId: string): Promise<CommentThread[]> {
  const sql = await db();
  await sql`
    update dp_comment
    set archived_at = now(), updated_at = now()
    where id = ${commentId}::uuid
      and lower(slug) = lower(${slug})
  `;
  return listCommentsForSlug(slug);
}

export async function saveInlineHtml(
  slug: string,
  input: z.infer<typeof inlineSaveSchema>,
): Promise<{ updatedAt: string }> {
  const sql = await db();
  const cleaned = stripReviewArtifacts(input.html);
  const tracked = injectTracker(cleaned, slug);

  const [row] = await sql<{ updated_at: Date }[]>`
    update dp_page
    set html = ${tracked},
        title = coalesce(${input.title?.trim() || null}, title),
        updated_at = now()
    where lower(slug) = lower(${slug})
      and archived_at is null
    returning updated_at
  `;
  if (!row) throw new Error('Không tìm thấy tài liệu để lưu.');
  return { updatedAt: toIso(row.updated_at)! };
}

export async function createReviewShareLink(
  slug: string,
  input: z.infer<typeof reviewLinkCreateSchema>,
  origin: string,
): Promise<{ url: string; shareLinks: ReviewLinkRow[] }> {
  const sql = await db();
  const { raw, hash } = generateReviewToken();
  const expiresAt = new Date(Date.now() + input.ttlDays * 86_400_000).toISOString();

  await sql`
    insert into dp_review_link (slug, label, allow_edit, token_hash, expires_at)
    values (${slug}, ${input.label.trim()}, ${input.allowEdit}, ${hash}, ${expiresAt}::timestamptz)
  `;

  const shareLinks = await listActiveReviewLinks(slug);
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    url: `${cleanOrigin}/review/${encodeURIComponent(raw)}`,
    shareLinks,
  };
}

export async function revokeReviewShareLink(slug: string, linkId: string): Promise<ReviewLinkRow[]> {
  const sql = await db();
  await sql`
    update dp_review_link
    set revoked_at = now()
    where id = ${linkId}::uuid
      and lower(slug) = lower(${slug})
  `;
  return listActiveReviewLinks(slug);
}
