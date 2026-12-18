import { z } from 'zod';

export const CHANNELS = ['zalo', 'email', 'facebook', 'meeting', 'other'] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = {
  zalo: 'Zalo',
  email: 'Email',
  facebook: 'Facebook',
  meeting: 'Họp trực tiếp',
  other: 'Khác',
};

export const PAGE_KINDS = ['proposal', 'quote', 'demo'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];
export const PAGE_KIND_LABEL: Record<PageKind, string> = {
  proposal: 'Proposal',
  quote: 'Báo giá',
  demo: 'Demo',
};

export const DEVICES = ['mobile', 'tablet', 'desktop'] as const;
export type Device = (typeof DEVICES)[number];
export const DEVICE_LABEL: Record<Device, string> = {
  mobile: 'Điện thoại',
  tablet: 'Máy tính bảng',
  desktop: 'Máy tính',
};

export const MILESTONE_LABEL: Record<string, string> = {
  scroll_50: 'Đọc ≥ 50%',
  scroll_80: 'Đọc gần hết',
  interact: 'Tương tác',
  select_tier: 'Chọn gói / báo giá',
  print_pdf: 'In / Lưu PDF',
  cta_click: 'Bấm liên hệ / CTA',
};

export const COMMENT_SCOPES = ['pin', 'quote', 'page'] as const;
export type CommentScope = (typeof COMMENT_SCOPES)[number];
export const COMMENT_SCOPE_LABEL: Record<CommentScope, string> = {
  pin: 'Ghim khối',
  quote: 'Trích dẫn chữ',
  page: 'Toàn trang',
};

export const COMMENT_AUTHOR_KINDS = ['admin', 'guest', 'ai'] as const;
export type CommentAuthorKind = (typeof COMMENT_AUTHOR_KINDS)[number];

export const COMMENT_STATUSES = ['open', 'resolved'] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

/** Turn Vietnamese title or filename into a valid URL slug (a-z, 0-9, -). */
export function slugifySlug(raw: string): string {
  return raw
    .trim()
    .replace(/\.html?$/i, '')
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function buildPageUrl(origin: string, slug: string, code?: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const base = `${cleanOrigin}/p/${slug}`;
  if (!code) return base;
  return `${base}?k=${encodeURIComponent(code)}`;
}

/**
 * Ensure uploaded HTML carries `noindex,nofollow` and the first-party `/t.js` tracker bound to `slug`.
 * Strips any prior `/t.js` tag so re-uploading or renaming never duplicates beacons.
 */
export function injectTracker(html: string, slug: string): string {
  let out = html.replace(/<script\b[^>]*\bsrc\s*=\s*["']\/t\.js[^"']*["'][^>]*>\s*<\/script>\s*/gi, '');
  if (!/<meta\b[^>]*\bname\s*=\s*["']robots["'][^>]*>/i.test(out)) {
    const noindex = '<meta name="robots" content="noindex,nofollow">';
    if (/<head\b[^>]*>/i.test(out)) {
      out = out.replace(/<head\b[^>]*>/i, (m) => `${m}\n  ${noindex}`);
    } else {
      out = `${noindex}\n${out}`;
    }
  }
  const tag = `<script src="/t.js" data-slug="${slug}" defer></script>`;
  if (/<\/body>/i.test(out)) {
    return out.replace(/<\/body>/i, `${tag}\n</body>`);
  }
  return `${out}\n${tag}\n`;
}

/** Strip injected review-studio overlay markup/attributes before persisting edited HTML. */
export function stripReviewArtifacts(html: string): string {
  let out = html;
  out = out.replace(/<style\b[^>]*\bid\s*=\s*["']__dp_review_style["'][^>]*>[\s\S]*?<\/style>\s*/gi, '');
  out = out.replace(/<(?:div|span|button)\b[^>]*\bdata-dp-review-ui\b[^>]*>[\s\S]*?<\/\s*(?:div|span|button)>/gi, '');
  out = out.replace(/<mark\b[^>]*\bdata-dp-quote\b[^>]*>([\s\S]*?)<\/mark>/gi, '$1');
  out = out.replace(/\s+contenteditable\s*=\s*["'](?:true|false|plaintext-only)["']/gi, '');
  out = out.replace(/\s+data-dp-editable\s*=\s*["'][^"']*["']/gi, '');
  out = out.replace(/\s+data-dp-hover\s*=\s*["'][^"']*["']/gi, '');
  out = out.replace(/\s+data-dp-active\s*=\s*["'][^"']*["']/gi, '');
  out = out.replace(/\s+data-dp-edited\s*=\s*["'][^"']*["']/gi, '');
  return out;
}

export type HeatLevel = 'hot' | 'warm' | 'viewed' | 'cold';

export type EngagementSummary = {
  score: number;
  heat: HeatLevel;
  label: string;
  forwarded: boolean;
};

/**
 * Convert raw engagement metrics into a 0-100 sales heat score.
 * Forwarded links (2+ distinct devices/browsers), deep reading time, scroll depth,
 * and CTA clicks carry the strongest signal so agencies know who to follow up first.
 */
export function computeEngagement(input: {
  sessions: number;
  uniqueVisitors: number;
  maxActiveSec: number;
  totalActiveSec: number;
  maxScrollPct: number;
  interactions: number;
  ctaClicks: number;
}): EngagementSummary {
  const { sessions, uniqueVisitors, maxActiveSec, totalActiveSec, maxScrollPct, interactions, ctaClicks } = input;
  const forwarded = uniqueVisitors >= 2;
  if (sessions <= 0) {
    return { score: 0, heat: 'cold', label: 'Chưa mở', forwarded: false };
  }

  let score = 10;
  if (uniqueVisitors > 1) score += Math.min(50, (uniqueVisitors - 1) * 25);
  if (sessions > uniqueVisitors) score += Math.min(18, (sessions - uniqueVisitors) * 6);
  score += Math.min(25, Math.round(maxActiveSec / 5));
  score += Math.round(Math.min(100, Math.max(0, maxScrollPct)) * 0.15);
  if (interactions > 0) score += interactions >= 4 ? 20 : 14;
  if (ctaClicks > 0) score += 25;
  score = Math.min(100, score);

  if (score >= 60 || (forwarded && totalActiveSec >= 30) || ctaClicks > 0) {
    return { score, heat: 'hot', label: 'Rất nóng', forwarded };
  }
  if (score >= 30 || maxActiveSec >= 45 || interactions >= 2) {
    return { score, heat: 'warm', label: 'Quan tâm', forwarded };
  }
  return { score, heat: 'viewed', label: 'Đã mở', forwarded };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${m}p` : `${m}p ${rem}s`;
}

export function relativeTimeVi(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return `${days} ngày trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
}

export type EmailDraft = {
  to: string | null;
  subject: string;
  body: string;
  mailtoHref: string;
};

export function buildEmailDraft(input: {
  recipient: string;
  recipientEmail?: string | null;
  itemTitle: string;
  kind: PageKind;
  url: string;
  subject?: string | null;
  note?: string | null;
  brandName?: string;
  brandSignature?: string;
}): EmailDraft {
  const to = input.recipientEmail?.trim() || null;
  const brand = input.brandName?.trim() || 'DeckPulse';
  const sig = input.brandSignature?.trim() || brand;
  const kindWord =
    input.kind === 'quote' ? 'báo giá' : input.kind === 'demo' ? 'bản demo tương tác' : 'đề xuất';
  const subject = input.subject?.trim() || `${brand} | Gửi ${kindWord}: ${input.itemTitle}`;

  const lines: string[] = [
    `Kính gửi ${input.recipient.trim()},`,
    '',
    `Bên em trân trọng gửi Anh/Chị đường link xem trực tuyến ${kindWord} "${input.itemTitle}" (xem mượt trên cả điện thoại lẫn máy tính):`,
    '',
    `→ Link xem trực tiếp: ${input.url}`,
  ];

  if (input.note?.trim()) {
    lines.push('', `Ghi chú thêm: ${input.note.trim()}`);
  }

  lines.push(
    '',
    'Anh/Chị xem qua, nếu cần điều chỉnh hạng mục, ngân sách hoặc lịch triển khai thì phản hồi giúp em nhé.',
    '',
    'Trân trọng,',
    sig,
  );

  const body = lines.join('\n');
  const mailtoHref = `mailto:${to ?? ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { to, subject, body, mailtoHref };
}

// ── Zod schemas ───────────────────────────────────────────────────────────────

export const slugParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9-]{1,80}$/, 'Slug chỉ gồm chữ thường, số và dấu gạch ngang (1–80 ký tự).');

const optEmail = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().email('Email không hợp lệ.').max(200).optional(),
);

export const pageUploadSchema = z.object({
  slug: slugParamSchema,
  title: z.string().trim().min(1, 'Nhập tiêu đề tài liệu.').max(200),
  kind: z.enum(PAGE_KINDS).default('proposal'),
  html: z
    .string()
    .min(20, 'Nội dung HTML quá ngắn.')
    .refine((s) => new TextEncoder().encode(s).byteLength <= 4 * 1024 * 1024, 'File HTML vượt quá 4 MB.'),
});

export const linkCreateSchema = z.object({
  slug: slugParamSchema,
  recipient: z.string().trim().min(1, 'Nhập tên người nhận / khách hàng.').max(160),
  recipientEmail: optEmail,
  channel: z.enum(CHANNELS).default('zalo'),
  code: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{3,32}$/, 'Mã ngắn chỉ gồm chữ, số, dấu - hoặc _ (3–32 ký tự).')
      .optional(),
  ),
  emailSubject: z.string().trim().max(200).optional(),
  note: z.string().trim().max(500).optional(),
});

export const beaconInputSchema = z.object({
  sid: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
  slug: slugParamSchema,
  vid: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/).optional(),
  k: z.string().trim().max(32).optional(),
  r: z.string().trim().max(80).optional(),
  device: z.enum(DEVICES).optional(),
  ref: z.string().trim().max(120).optional(),
  activeSec: z.coerce.number().int().min(0).max(7200).default(0),
  scrollPct: z.coerce.number().int().min(0).max(100).default(0),
  section: z.string().trim().max(120).optional(),
  interactions: z.coerce.number().int().min(0).max(500).default(0),
  ctaClicks: z.coerce.number().int().min(0).max(50).default(0),
  milestones: z.array(z.string().trim().regex(/^[a-z0-9_-]{1,32}$/)).max(20).default([]),
});

export const commentAnchorSchema = z.object({
  selector: z.string().trim().max(500).optional(),
  reviewId: z.string().trim().max(120).optional(),
  tag: z.string().trim().max(32).optional(),
  elementLabel: z.string().trim().max(80).optional(),
  section: z.string().trim().max(160).optional(),
  quoteText: z.string().trim().max(600).optional(),
  prefix: z.string().trim().max(160).optional(),
  suffix: z.string().trim().max(160).optional(),
  blockText: z.string().trim().max(800).optional(),
  posX: z.number().min(0).max(1).optional(),
  posY: z.number().min(0).max(1).optional(),
  docY: z.number().min(0).max(200000).optional(),
});

export type CommentAnchor = z.infer<typeof commentAnchorSchema>;

export const commentCreateSchema = z.object({
  parentId: z.string().uuid().optional(),
  scope: z.enum(COMMENT_SCOPES).default('pin'),
  anchor: commentAnchorSchema.optional(),
  body: z.string().trim().min(1, 'Nhập nội dung góp ý.').max(4000),
  authorName: z.string().trim().min(1).max(120).optional(),
});

export const guestCommentCreateSchema = commentCreateSchema.extend({
  authorName: z.string().trim().min(1, 'Nhập tên của bạn trước khi gửi góp ý.').max(120),
});

export const commentPatchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('resolve'),
    resolved: z.boolean(),
    resolutionNote: z.string().trim().max(1000).optional(),
    actorName: z.string().trim().max(120).optional(),
  }),
  z.object({
    action: z.literal('archive'),
  }),
]);

export const guestCommentResolveSchema = z.object({
  resolved: z.boolean(),
  resolutionNote: z.string().trim().max(1000).optional(),
  actorName: z.string().trim().max(120).optional(),
});

export const inlineSaveSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  html: z
    .string()
    .min(20, 'Nội dung HTML quá ngắn.')
    .refine((s) => new TextEncoder().encode(s).byteLength <= 4 * 1024 * 1024, 'File HTML vượt quá 4 MB.'),
});

export const reviewLinkCreateSchema = z.object({
  label: z.string().trim().min(1, 'Nhập tên nhãn cho link review.').max(160),
  allowEdit: z.boolean().default(false),
  ttlDays: z.coerce.number().int().min(1).max(90).default(14),
});

export type CommentReply = {
  id: string;
  parentId: string;
  body: string;
  authorKind: CommentAuthorKind;
  authorName: string;
  createdAt: string;
};

export type CommentThread = {
  id: string;
  slug: string;
  scope: CommentScope;
  anchor: CommentAnchor;
  body: string;
  authorKind: CommentAuthorKind;
  authorName: string;
  status: CommentStatus;
  resolvedAt: string | null;
  resolvedByName: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
  replies: CommentReply[];
};

export type ReviewLinkRow = {
  id: string;
  slug: string;
  label: string;
  allowEdit: boolean;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
};

export type ReviewContext = {
  slug: string;
  title: string;
  kind: PageKind;
  iframeUrl: string;
  publicUrl: string;
  updatedAt: string;
  viewerMode: 'admin' | 'guest';
  viewerName: string | null;
  canComment: boolean;
  canResolve: boolean;
  canArchive: boolean;
  canEditHtml: boolean;
  canShare: boolean;
  shareLabel?: string;
  shareExpiresAt?: string;
  comments: CommentThread[];
  shareLinks: ReviewLinkRow[];
};

export function buildAiFeedbackPrompt(slug: string, title: string, threads: readonly CommentThread[]): string {
  const open = threads.filter((t) => t.status === 'open');
  if (open.length === 0) {
    return `Tài liệu "${title}" (/p/${slug}) hiện không còn góp ý nào đang mở.`;
  }
  const lines: string[] = [
    `Hãy xử lý ${open.length} góp ý đang mở trên tài liệu HTML "${title}" (slug: ${slug}):`,
    '',
  ];
  open.forEach((t, idx) => {
    const scopeText = COMMENT_SCOPE_LABEL[t.scope];
    const where: string[] = [scopeText];
    if (t.anchor.section) where.push(`Mục: ${t.anchor.section}`);
    if (t.anchor.elementLabel) where.push(t.anchor.elementLabel);
    if (t.anchor.selector) where.push(`selector: \`${t.anchor.selector}\``);

    lines.push(`${idx + 1}. [${where.join(' · ')}]`);
    if (t.anchor.quoteText) lines.push(`   - Đoạn trích dẫn: "${t.anchor.quoteText}"`);
    else if (t.anchor.blockText) lines.push(`   - Nội dung khối hiện tại: "${t.anchor.blockText.slice(0, 180)}"`);
    lines.push(`   - Yêu cầu (${t.authorName}): ${t.body}`);
    for (const r of t.replies) {
      lines.push(`   - Phản hồi (${r.authorName}): ${r.body}`);
    }
    lines.push('');
  });
  return lines.join('\n').trim();
}
