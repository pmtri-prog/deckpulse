import 'server-only';

import { randomBytes } from 'node:crypto';
import type { z } from 'zod';

import { hashAnalyticsId } from './auth';
import { db } from './db';
import { getBrandConfig } from './env';
import {
  type beaconInputSchema,
  buildEmailDraft,
  buildPageUrl,
  type Channel,
  computeEngagement,
  type Device,
  type EmailDraft,
  type EngagementSummary,
  injectTracker,
  type linkCreateSchema,
  type PageKind,
  type pageUploadSchema,
} from './schemas';

function toIso(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  return v instanceof Date ? v.toISOString() : String(v);
}

function generateShortCode(): string {
  // 6 unambiguous lowercase alphanumeric characters (no 0/o/1/l).
  const alphabet = '23456789abcdefghjkmnpqrstuvwxyz';
  const bytes = randomBytes(6);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export async function getPublicPage(slug: string): Promise<{
  slug: string;
  title: string;
  kind: PageKind;
  html: string;
} | null> {
  const sql = await db();
  const [row] = await sql<{ slug: string; title: string; kind: PageKind; html: string }[]>`
    select slug, title, kind, html
    from dp_page
    where lower(slug) = lower(${slug})
      and archived_at is null
    limit 1
  `;
  return row ?? null;
}

export async function publishPage(
  input: z.infer<typeof pageUploadSchema>,
  origin: string,
): Promise<{ id: string; slug: string; title: string; kind: PageKind; url: string; updated: boolean }> {
  const sql = await db();
  const trackedHtml = injectTracker(input.html, input.slug);

  const [existing] = await sql<{ id: string }[]>`
    select id from dp_page where lower(slug) = lower(${input.slug}) limit 1
  `;

  if (existing) {
    await sql`
      update dp_page
      set title = ${input.title},
          kind = ${input.kind},
          html = ${trackedHtml},
          archived_at = null,
          updated_at = now()
      where id = ${existing.id}::uuid
    `;
    return {
      id: existing.id,
      slug: input.slug,
      title: input.title,
      kind: input.kind,
      url: buildPageUrl(origin, input.slug),
      updated: true,
    };
  }

  const [created] = await sql<{ id: string }[]>`
    insert into dp_page (slug, title, kind, html)
    values (${input.slug}, ${input.title}, ${input.kind}, ${trackedHtml})
    returning id
  `;

  return {
    id: created.id,
    slug: input.slug,
    title: input.title,
    kind: input.kind,
    url: buildPageUrl(origin, input.slug),
    updated: false,
  };
}

export async function setPageArchived(id: string, archived: boolean): Promise<void> {
  const sql = await db();
  await sql`
    update dp_page
    set archived_at = ${archived ? sql`now()` : null},
        updated_at = now()
    where id = ${id}::uuid
  `;
}

export async function deletePage(id: string): Promise<void> {
  const sql = await db();
  await sql`delete from dp_page where id = ${id}::uuid`;
}

export async function createTrackingLink(
  input: z.infer<typeof linkCreateSchema>,
  origin: string,
): Promise<{
  id: string;
  code: string;
  slug: string;
  url: string;
  recipient: string;
  recipientEmail: string | null;
  emailDraft: EmailDraft;
}> {
  const sql = await db();
  const brand = getBrandConfig();

  const [page] = await sql<{ slug: string; title: string; kind: PageKind }[]>`
    select slug, title, kind
    from dp_page
    where lower(slug) = lower(${input.slug})
      and archived_at is null
    limit 1
  `;
  if (!page) {
    throw new Error(`Không tìm thấy trang "${input.slug}". Hãy tải file HTML lên trước.`);
  }

  let code = input.code?.trim();
  if (code) {
    const [dup] = await sql<{ id: string }[]>`
      select id from dp_link where lower(code) = lower(${code}) limit 1
    `;
    if (dup) throw new Error(`Mã ngắn "${code}" đã tồn tại. Hãy chọn mã khác hoặc để trống.`);
  } else {
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateShortCode();
      const [dup] = await sql<{ id: string }[]>`
        select id from dp_link where lower(code) = lower(${candidate}) limit 1
      `;
      if (!dup) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error('Không sinh được mã ngắn mới, hãy thử lại.');
  }

  const recipientEmail = input.recipientEmail?.trim() || null;
  const emailSubject = input.emailSubject?.trim() || null;
  const note = input.note?.trim() || null;

  const [created] = await sql<{ id: string }[]>`
    insert into dp_link (code, slug, recipient, recipient_email, email_subject, channel, note)
    values (${code}, ${page.slug}, ${input.recipient}, ${recipientEmail}, ${emailSubject}, ${input.channel}, ${note})
    returning id
  `;

  const url = buildPageUrl(origin, page.slug, code);
  const emailDraft = buildEmailDraft({
    recipient: input.recipient,
    recipientEmail,
    itemTitle: page.title,
    kind: page.kind,
    url,
    subject: emailSubject,
    note,
    brandName: brand.name,
    brandSignature: brand.signature,
  });

  return {
    id: created.id,
    code,
    slug: page.slug,
    url,
    recipient: input.recipient,
    recipientEmail,
    emailDraft,
  };
}

export async function setLinkArchived(id: string, archived: boolean): Promise<void> {
  const sql = await db();
  await sql`
    update dp_link
    set archived_at = ${archived ? sql`now()` : null}
    where id = ${id}::uuid
  `;
}

export async function recordBeacon(
  input: z.infer<typeof beaconInputSchema>,
  ctx: { ip: string; ua: string },
): Promise<void> {
  const sql = await db();
  const ipHash = hashAnalyticsId('ip', ctx.ip || 'unknown');
  const visitorKey = input.vid ? `c:${input.vid}` : `f:${ctx.ip}:${ctx.ua.slice(0, 80)}`;
  const visitorHash = hashAnalyticsId('vid', visitorKey);

  let linkId: string | null = null;
  let refTag: string | null = input.r?.trim().slice(0, 80) || null;
  const linkCode = input.k?.trim() || null;

  if (linkCode) {
    const [linkRow] = await sql<{ id: string }[]>`
      select id
      from dp_link
      where lower(code) = lower(${linkCode})
        and archived_at is null
      limit 1
    `;
    if (linkRow) {
      linkId = linkRow.id;
    } else if (!refTag) {
      refTag = linkCode.slice(0, 80);
    }
  }

  const milestones = Array.from(new Set(input.milestones.map((m) => m.trim()).filter(Boolean)))
    .sort()
    .slice(0, 20);

  await sql`
    insert into dp_visit (
      session_id, slug, link_id, ref_tag, visitor_hash, ip_hash, device, referrer,
      active_sec, max_scroll_pct, max_section, interactions, cta_clicks, milestones
    )
    values (
      ${input.sid},
      ${input.slug},
      ${linkId},
      ${refTag},
      ${visitorHash},
      ${ipHash},
      ${input.device ?? 'desktop'},
      ${input.ref ?? null},
      ${input.activeSec},
      ${input.scrollPct},
      ${input.section ?? null},
      ${input.interactions},
      ${input.ctaClicks},
      ${milestones}
    )
    on conflict (session_id) do update set
      active_sec     = greatest(dp_visit.active_sec, excluded.active_sec),
      max_scroll_pct = greatest(dp_visit.max_scroll_pct, excluded.max_scroll_pct),
      max_section    = case
                         when excluded.max_section is not null
                          and (excluded.max_scroll_pct >= dp_visit.max_scroll_pct or dp_visit.max_section is null)
                         then excluded.max_section
                         else dp_visit.max_section
                       end,
      interactions   = greatest(dp_visit.interactions, excluded.interactions),
      cta_clicks     = greatest(dp_visit.cta_clicks, excluded.cta_clicks),
      milestones     = (
        select coalesce(array_agg(m order by m), '{}')
        from (
          select distinct m
          from unnest(dp_visit.milestones || excluded.milestones) as m
          where m <> ''
          order by 1
          limit 20
        ) s
      ),
      last_seen_at   = now()
    where dp_visit.slug = excluded.slug
      and dp_visit.started_at > now() - interval '24 hours'
  `;
}

// ── Dashboard Overview Queries ────────────────────────────────────────────────

export type PageRow = {
  id: string;
  slug: string;
  title: string;
  kind: PageKind;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  url: string;
  openComments: number;
  sessions: number;
  uniqueVisitors: number;
};

export type LinkRow = {
  id: string;
  code: string;
  slug: string;
  itemTitle: string;
  kind: PageKind;
  recipient: string;
  recipientEmail: string | null;
  emailSubject: string | null;
  channel: Channel;
  note: string | null;
  archivedAt: string | null;
  createdAt: string;
  url: string;
  emailDraft: EmailDraft;
  sessions: number;
  uniqueVisitors: number;
  maxActiveSec: number;
  totalActiveSec: number;
  maxScrollPct: number;
  maxSection: string | null;
  interactions: number;
  ctaClicks: number;
  lastSeenAt: string | null;
  engagement: EngagementSummary;
};

export type VisitRow = {
  id: string;
  slug: string;
  itemTitle: string;
  linkCode: string | null;
  recipient: string | null;
  refTag: string | null;
  device: Device;
  referrer: string | null;
  activeSec: number;
  maxScrollPct: number;
  maxSection: string | null;
  interactions: number;
  ctaClicks: number;
  milestones: string[];
  startedAt: string;
  lastSeenAt: string;
};

export type DashboardOverview = {
  origin: string;
  totals: {
    hotLinks: number;
    forwardedLinks: number;
    sessions: number;
    uniqueVisitors: number;
    avgActiveSec: number;
    pagesCount: number;
  };
  pages: PageRow[];
  links: LinkRow[];
  recentVisits: VisitRow[];
};

export async function getDashboardOverview(
  origin: string,
  opts: { days?: number; slug?: string; includeArchived?: boolean } = {},
): Promise<DashboardOverview> {
  const sql = await db();
  const brand = getBrandConfig();
  const days = opts.days;
  const slugFilter = opts.slug?.trim().toLowerCase() || null;
  const includeArchived = Boolean(opts.includeArchived);

  const sinceIso = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null;

  const [pageRows, commentCounts, pageVisitAgg, linkRows, recentRows] = await Promise.all([
    sql<
      {
        id: string;
        slug: string;
        title: string;
        kind: PageKind;
        archived_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }[]
    >`
      select id, slug, title, kind, archived_at, created_at, updated_at
      from dp_page
      where ${includeArchived ? sql`true` : sql`archived_at is null`}
      order by updated_at desc
      limit 100
    `,

    sql<{ slug: string; cnt: number }[]>`
      select lower(slug) as slug, count(*)::int as cnt
      from dp_comment
      where parent_id is null
        and status = 'open'
        and archived_at is null
      group by lower(slug)
    `,

    sql<{ slug: string; sessions: number; unique_visitors: number }[]>`
      select
        lower(slug) as slug,
        count(*)::int as sessions,
        count(distinct visitor_hash)::int as unique_visitors
      from dp_visit
      where ${sinceIso ? sql`started_at >= ${sinceIso}::timestamptz` : sql`true`}
      group by lower(slug)
    `,

    sql<
      {
        id: string;
        code: string;
        slug: string;
        page_title: string | null;
        page_kind: PageKind | null;
        recipient: string;
        recipient_email: string | null;
        email_subject: string | null;
        channel: Channel;
        note: string | null;
        archived_at: Date | null;
        created_at: Date;
        sessions: number;
        unique_visitors: number;
        max_active_sec: number;
        total_active_sec: number;
        max_scroll_pct: number;
        max_section: string | null;
        interactions: number;
        cta_clicks: number;
        last_seen_at: Date | null;
      }[]
    >`
      select
        l.id, l.code, l.slug,
        p.title as page_title,
        p.kind as page_kind,
        l.recipient, l.recipient_email, l.email_subject, l.channel, l.note,
        l.archived_at, l.created_at,
        coalesce(v.sessions, 0)::int as sessions,
        coalesce(v.unique_visitors, 0)::int as unique_visitors,
        coalesce(v.max_active_sec, 0)::int as max_active_sec,
        coalesce(v.total_active_sec, 0)::int as total_active_sec,
        coalesce(v.max_scroll_pct, 0)::int as max_scroll_pct,
        v.max_section,
        coalesce(v.interactions, 0)::int as interactions,
        coalesce(v.cta_clicks, 0)::int as cta_clicks,
        v.last_seen_at
      from dp_link l
      left join dp_page p on lower(p.slug) = lower(l.slug)
      left join lateral (
        select
          count(*) as sessions,
          count(distinct visitor_hash) as unique_visitors,
          max(active_sec) as max_active_sec,
          sum(active_sec) as total_active_sec,
          max(max_scroll_pct) as max_scroll_pct,
          (array_agg(max_section order by max_scroll_pct desc, last_seen_at desc) filter (where max_section is not null))[1] as max_section,
          sum(interactions) as interactions,
          sum(cta_clicks) as cta_clicks,
          max(last_seen_at) as last_seen_at
        from dp_visit
        where link_id = l.id
          and ${sinceIso ? sql`started_at >= ${sinceIso}::timestamptz` : sql`true`}
      ) v on true
      where ${includeArchived ? sql`true` : sql`l.archived_at is null`}
        and ${slugFilter ? sql`lower(l.slug) = ${slugFilter}` : sql`true`}
      order by coalesce(v.last_seen_at, l.created_at) desc
      limit 150
    `,

    sql<
      {
        id: string;
        slug: string;
        page_title: string | null;
        link_code: string | null;
        recipient: string | null;
        ref_tag: string | null;
        device: Device;
        referrer: string | null;
        active_sec: number;
        max_scroll_pct: number;
        max_section: string | null;
        interactions: number;
        cta_clicks: number;
        milestones: string[] | null;
        started_at: Date;
        last_seen_at: Date;
      }[]
    >`
      select
        v.id, v.slug,
        p.title as page_title,
        l.code as link_code,
        l.recipient,
        v.ref_tag,
        v.device,
        v.referrer,
        v.active_sec,
        v.max_scroll_pct,
        v.max_section,
        v.interactions,
        v.cta_clicks,
        v.milestones,
        v.started_at,
        v.last_seen_at
      from dp_visit v
      left join dp_page p on lower(p.slug) = lower(v.slug)
      left join dp_link l on l.id = v.link_id
      where ${sinceIso ? sql`v.started_at >= ${sinceIso}::timestamptz` : sql`true`}
        and ${slugFilter ? sql`lower(v.slug) = ${slugFilter}` : sql`true`}
      order by v.last_seen_at desc
      limit 60
    `,
  ]);

  const commentMap = new Map(commentCounts.map((c) => [c.slug, Number(c.cnt)]));
  const visitAggMap = new Map(
    pageVisitAgg.map((a) => [a.slug, { sessions: Number(a.sessions), uniqueVisitors: Number(a.unique_visitors) }]),
  );

  const pages: PageRow[] = pageRows.map((p) => {
    const agg = visitAggMap.get(p.slug.toLowerCase());
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      kind: p.kind,
      archivedAt: toIso(p.archived_at),
      createdAt: toIso(p.created_at)!,
      updatedAt: toIso(p.updated_at)!,
      url: buildPageUrl(origin, p.slug),
      openComments: commentMap.get(p.slug.toLowerCase()) ?? 0,
      sessions: agg?.sessions ?? 0,
      uniqueVisitors: agg?.uniqueVisitors ?? 0,
    };
  });

  const links: LinkRow[] = linkRows
    .map((l) => {
      const itemTitle = l.page_title ?? l.slug;
      const kind: PageKind = l.page_kind ?? 'proposal';
      const url = buildPageUrl(origin, l.slug, l.code);
      const engagement = computeEngagement({
        sessions: Number(l.sessions),
        uniqueVisitors: Number(l.unique_visitors),
        maxActiveSec: Number(l.max_active_sec),
        totalActiveSec: Number(l.total_active_sec),
        maxScrollPct: Number(l.max_scroll_pct),
        interactions: Number(l.interactions),
        ctaClicks: Number(l.cta_clicks),
      });
      return {
        id: l.id,
        code: l.code,
        slug: l.slug,
        itemTitle,
        kind,
        recipient: l.recipient,
        recipientEmail: l.recipient_email,
        emailSubject: l.email_subject,
        channel: l.channel,
        note: l.note,
        archivedAt: toIso(l.archived_at),
        createdAt: toIso(l.created_at)!,
        url,
        emailDraft: buildEmailDraft({
          recipient: l.recipient,
          recipientEmail: l.recipient_email,
          itemTitle,
          kind,
          url,
          subject: l.email_subject,
          note: l.note,
          brandName: brand.name,
          brandSignature: brand.signature,
        }),
        sessions: Number(l.sessions),
        uniqueVisitors: Number(l.unique_visitors),
        maxActiveSec: Number(l.max_active_sec),
        totalActiveSec: Number(l.total_active_sec),
        maxScrollPct: Number(l.max_scroll_pct),
        maxSection: l.max_section,
        interactions: Number(l.interactions),
        ctaClicks: Number(l.cta_clicks),
        lastSeenAt: toIso(l.last_seen_at),
        engagement,
      };
    })
    .sort((a, b) => {
      if (b.engagement.score !== a.engagement.score) return b.engagement.score - a.engagement.score;
      return new Date(b.lastSeenAt ?? b.createdAt).getTime() - new Date(a.lastSeenAt ?? a.createdAt).getTime();
    });

  const recentVisits: VisitRow[] = recentRows.map((v) => ({
    id: v.id,
    slug: v.slug,
    itemTitle: v.page_title ?? v.slug,
    linkCode: v.link_code,
    recipient: v.recipient,
    refTag: v.ref_tag,
    device: v.device,
    referrer: v.referrer,
    activeSec: Number(v.active_sec),
    maxScrollPct: Number(v.max_scroll_pct),
    maxSection: v.max_section,
    interactions: Number(v.interactions),
    ctaClicks: Number(v.cta_clicks),
    milestones: v.milestones ?? [],
    startedAt: toIso(v.started_at)!,
    lastSeenAt: toIso(v.last_seen_at)!,
  }));

  const [visitSummary] = await sql<{ sessions: number; unique_visitors: number; avg_active_sec: number }[]>`
    select
      count(*)::int as sessions,
      count(distinct visitor_hash)::int as unique_visitors,
      coalesce(round(avg(active_sec))::int, 0) as avg_active_sec
    from dp_visit
    where ${sinceIso ? sql`started_at >= ${sinceIso}::timestamptz` : sql`true`}
      and ${slugFilter ? sql`lower(slug) = ${slugFilter}` : sql`true`}
  `;

  return {
    origin,
    totals: {
      hotLinks: links.filter((l) => l.engagement.heat === 'hot').length,
      forwardedLinks: links.filter((l) => l.engagement.forwarded).length,
      sessions: Number(visitSummary?.sessions ?? 0),
      uniqueVisitors: Number(visitSummary?.unique_visitors ?? 0),
      avgActiveSec: Number(visitSummary?.avg_active_sec ?? 0),
      pagesCount: pages.filter((p) => !p.archivedAt).length,
    },
    pages,
    links,
    recentVisits,
  };
}
