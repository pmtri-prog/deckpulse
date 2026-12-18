import { headers } from 'next/headers';
import Link from 'next/link';

import { CopyButton } from '@/components/CopyButton';
import { EmailDraftButton } from '@/components/EmailDraftButton';
import { LinkBuilderCard } from '@/components/LinkBuilderCard';
import { PageUploadCard } from '@/components/PageUploadCard';
import { ArchiveLinkButton, ArchivePageButton, DeletePageButton, LogoutButton } from '@/components/RowActions';
import { SelfExcludeToggle } from '@/components/SelfExcludeToggle';
import { requireAdminPage } from '@/lib/auth';
import { getDashboardOverview } from '@/lib/decks';
import { getBrandConfig, resolveOrigin } from '@/lib/env';
import {
  CHANNEL_LABEL,
  DEVICE_LABEL,
  formatDuration,
  MILESTONE_LABEL,
  PAGE_KIND_LABEL,
  relativeTimeVi,
} from '@/lib/schemas';

export const dynamic = 'force-dynamic';

const WINDOWS = [
  { key: '7', label: '7 ngày', days: 7 },
  { key: '30', label: '30 ngày', days: 30 },
  { key: 'all', label: 'Tất cả', days: undefined },
] as const;

function HeatBadge({ heat, score, label }: { heat: string; score: number; label: string }) {
  const cls =
    heat === 'hot'
      ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
      : heat === 'warm'
        ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
        : heat === 'viewed'
          ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
          : 'bg-slate-100 text-slate-600';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {heat === 'hot' ? '🔥 ' : ''}
      {label}
      {score > 0 ? ` · ${score}đ` : ''}
    </span>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; slug?: string; archived?: string }>;
}) {
  await requireAdminPage();

  const sp = await searchParams;
  const reqHeaders = await headers();
  const origin = resolveOrigin(reqHeaders);
  const brand = getBrandConfig();

  const winKey = sp.days === '7' || sp.days === 'all' ? sp.days : '30';
  const days = WINDOWS.find((w) => w.key === winKey)?.days;
  const slugFilter = sp.slug?.trim().toLowerCase() || undefined;
  const includeArchived = sp.archived === '1';

  const overview = await getDashboardOverview(origin, { days, slug: slugFilter, includeArchived });
  const activePages = overview.pages.filter((p) => !p.archivedAt);

  const qs = (patch: Record<string, string | undefined>) => {
    const merged: Record<string, string | undefined> = {
      days: winKey === '30' ? undefined : winKey,
      slug: slugFilter,
      archived: includeArchived ? '1' : undefined,
      ...patch,
    };
    const s = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as [string, string][]).toString();
    return s ? `/?${s}` : '/';
  };

  return (
    <div className="min-h-dvh bg-canvas pb-16">
      <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-xs font-bold text-white">
                {brand.name.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <span className="text-sm font-bold text-ink">{brand.name}</span>
                <span className="ml-2 hidden rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-muted sm:inline">
                  {brand.tagline}
                </span>
              </div>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SelfExcludeToggle />
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-6 sm:px-6">
        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-ink">
              {slugFilter ? `Theo dõi tài liệu: /p/${slugFilter}` : 'Theo dõi Proposal & Báo giá HTML'}
            </h1>
            <p className="text-xs text-muted">
              Tải file <code className="rounded bg-white px-1">.html</code> lên, tạo link riêng cho từng khách, bắt tín hiệu forward và sửa trực tiếp trên trình duyệt.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {slugFilter && (
              <Link
                href={qs({ slug: undefined })}
                className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink hover:border-accent"
              >
                ← Xem tất cả tài liệu
              </Link>
            )}
            <div className="inline-flex rounded-xl border border-line bg-white p-0.5 text-xs">
              {WINDOWS.map((w) => (
                <Link
                  key={w.key}
                  href={qs({ days: w.key === '30' ? undefined : w.key })}
                  className={`rounded-lg px-3 py-1 font-medium transition ${
                    winKey === w.key ? 'bg-accent text-white' : 'text-muted hover:text-ink'
                  }`}
                >
                  {w.label}
                </Link>
              ))}
            </div>
            <Link
              href={qs({ archived: includeArchived ? undefined : '1' })}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                includeArchived
                  ? 'border-accent bg-indigo-50 text-accent'
                  : 'border-line bg-white text-muted hover:text-ink'
              }`}
            >
              {includeArchived ? 'Đang hiện mục đã ẩn' : 'Hiện mục đã ẩn'}
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted">Link đang nóng</p>
            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-2xl font-bold tabular-nums text-ink">{overview.totals.hotLinks}</p>
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                🔥 Ưu tiên gọi
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted">Phát hiện Forward</p>
            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-2xl font-bold tabular-nums text-ink">{overview.totals.forwardedLinks}</p>
              <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
                ↪ khách gửi nội bộ
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted">Lượt mở / Thiết bị</p>
            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-2xl font-bold tabular-nums text-ink">{overview.totals.sessions}</p>
              <span className="text-xs text-muted">{overview.totals.uniqueVisitors} thiết bị</span>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
            <p className="text-xs font-medium text-muted">Thời gian đọc TB</p>
            <div className="mt-2 flex items-baseline justify-between">
              <p className="text-2xl font-bold tabular-nums text-ink">{formatDuration(overview.totals.avgActiveSec)}</p>
              <span className="text-xs text-muted">{overview.totals.pagesCount} trang HTML</span>
            </div>
          </div>
        </section>

        {/* Upload + Tracking Link Builder */}
        <div className="grid gap-5 lg:grid-cols-2">
          <PageUploadCard origin={origin} />
          <LinkBuilderCard
            pages={activePages.map((p) => ({ slug: p.slug, title: p.title }))}
            defaultSlug={slugFilter}
          />
        </div>

        {/* Uploaded HTML Pages */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <div>
              <h2 className="text-base font-semibold text-ink">Trang HTML đã tải lên ({overview.pages.length})</h2>
              <p className="text-xs text-muted">
                Bấm <strong>Review &amp; Sửa chữ</strong> để chỉnh trực tiếp nội dung HTML hoặc ghim góp ý cùng khách.
              </p>
            </div>
          </div>

          {overview.pages.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted">
              Chưa có trang HTML nào. Kéo thả 1 file <code className="rounded bg-canvas px-1.5 py-0.5">.html</code> lên mục số 1 để bắt đầu!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-3">Tài liệu</th>
                    <th className="px-3 py-3">Loại</th>
                    <th className="px-3 py-3">Lượt xem</th>
                    <th className="px-3 py-3">Góp ý mở</th>
                    <th className="px-3 py-3">Cập nhật</th>
                    <th className="px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.pages.map((p) => (
                    <tr key={p.id} className={p.archivedAt ? 'bg-slate-50/70 opacity-60' : 'hover:bg-canvas/60'}>
                      <td className="px-5 py-3.5">
                        <Link
                          href={qs({ slug: p.slug })}
                          className="font-semibold text-ink hover:text-accent hover:underline"
                        >
                          {p.title}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] text-muted">/p/{p.slug}</p>
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {PAGE_KIND_LABEL[p.kind]}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 tabular-nums text-ink">
                        <strong>{p.sessions}</strong>{' '}
                        <span className="text-muted">({p.uniqueVisitors} thiết bị)</span>
                      </td>
                      <td className="px-3 py-3.5">
                        {p.openComments > 0 ? (
                          <Link
                            href={`/studio/${p.slug}`}
                            className="inline-flex items-center rounded-full bg-orange-50 px-2.5 py-0.5 font-semibold text-orange-700 ring-1 ring-orange-200"
                          >
                            {p.openComments} góp ý mở
                          </Link>
                        ) : (
                          <span className="text-muted">0</span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-muted">{relativeTimeVi(p.updatedAt)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center justify-end gap-2.5">
                          <Link
                            href={`/studio/${p.slug}`}
                            className="rounded-lg bg-indigo-50 px-2.5 py-1 font-semibold text-accent hover:bg-indigo-100"
                          >
                            Review &amp; Sửa
                          </Link>
                          <CopyButton text={p.url} label="Chép link" />
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-medium text-muted hover:text-ink"
                          >
                            Mở ↗
                          </a>
                          <ArchivePageButton id={p.id} archived={Boolean(p.archivedAt)} />
                          <DeletePageButton id={p.id} title={p.title} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Tracked Recipient Links & Forward Detection */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="text-base font-semibold text-ink">
              Theo dõi người xem &amp; chuyển tiếp ({overview.links.length})
            </h2>
            <p className="text-xs text-muted">
              Sắp xếp theo độ nóng. Khi 1 link gửi cho 1 người được mở từ <strong>2 thiết bị trở lên</strong>, hệ thống tự gắn nhãn <strong>Đã chuyển tiếp</strong>.
            </p>
          </div>

          {overview.links.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted">
              Chưa có link tracking nào. Tạo link ở mục số 2 để bắt đầu đo ai mở và ai forward.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-3">Tài liệu / Người nhận</th>
                    <th className="px-3 py-3">Độ nóng &amp; Forward</th>
                    <th className="px-3 py-3">Thời gian đọc</th>
                    <th className="px-3 py-3">Cuộn trang &amp; Mục sâu nhất</th>
                    <th className="px-3 py-3">Kênh</th>
                    <th className="px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.links.map((l) => (
                    <tr
                      key={l.id}
                      className={
                        l.archivedAt
                          ? 'bg-slate-50/70 opacity-60'
                          : l.engagement.heat === 'hot'
                            ? 'bg-rose-50/25 hover:bg-rose-50/45'
                            : 'hover:bg-canvas/60'
                      }
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-ink">{l.itemTitle}</p>
                        <p className="mt-0.5 text-muted">
                          Gửi: <strong className="font-medium text-ink">{l.recipient}</strong>
                          <span className="ml-1.5 font-mono text-[11px] text-muted">?k={l.code}</span>
                        </p>
                        {l.lastSeenAt && (
                          <p className="mt-0.5 text-[11px] text-muted">Mở gần nhất: {relativeTimeVi(l.lastSeenAt)}</p>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex flex-col items-start gap-1.5">
                          <HeatBadge
                            heat={l.engagement.heat}
                            score={l.engagement.score}
                            label={l.engagement.label}
                          />
                          {l.engagement.forwarded && (
                            <span className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700 ring-1 ring-purple-200">
                              ↪ Đã chuyển tiếp · {l.uniqueVisitors} thiết bị
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 tabular-nums">
                        <p className="font-semibold text-ink">{formatDuration(l.maxActiveSec)}</p>
                        <p className="text-[11px] text-muted">
                          {l.sessions} lượt · tổng {formatDuration(l.totalActiveSec)}
                        </p>
                      </td>
                      <td className="px-3 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="inline-block h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
                            <span
                              className="block h-full rounded-full bg-accent"
                              style={{ width: `${Math.min(100, l.maxScrollPct)}%` }}
                            />
                          </span>
                          <span className="font-medium tabular-nums text-ink">{l.maxScrollPct}%</span>
                        </div>
                        {l.maxSection && (
                          <p className="mt-1 max-w-[220px] truncate text-[11px] text-muted" title={l.maxSection}>
                            Mục: {l.maxSection}
                          </p>
                        )}
                        {l.ctaClicks > 0 && (
                          <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                            ✓ Đã bấm CTA ({l.ctaClicks})
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="rounded-md border border-line bg-white px-2 py-0.5 text-[11px] font-medium text-ink">
                          {CHANNEL_LABEL[l.channel]}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center justify-end gap-2.5">
                          <CopyButton text={l.url} label="Chép link" />
                          <EmailDraftButton draft={l.emailDraft} />
                          <ArchiveLinkButton id={l.id} archived={Boolean(l.archivedAt)} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Visits Stream */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="text-base font-semibold text-ink">Nhật ký lượt mở gần đây ({overview.recentVisits.length})</h2>
          </div>

          {overview.recentVisits.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-muted">Chưa có lượt truy cập nào trong khoảng thời gian này.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-5 py-2.5">Thời gian</th>
                    <th className="px-3 py-2.5">Tài liệu / Người nhận</th>
                    <th className="px-3 py-2.5">Thiết bị &amp; Nguồn</th>
                    <th className="px-3 py-2.5">Đọc &amp; Cuộn</th>
                    <th className="px-5 py-2.5">Tín hiệu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {overview.recentVisits.map((v) => (
                    <tr key={v.id} className="hover:bg-canvas/60">
                      <td className="px-5 py-3 whitespace-nowrap text-muted">{relativeTimeVi(v.lastSeenAt)}</td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-ink">{v.itemTitle}</p>
                        <p className="text-[11px] text-muted">
                          {v.recipient ? `${v.recipient} (?k=${v.linkCode})` : v.refTag ? `ref: ${v.refTag}` : 'Link trực tiếp'}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-muted">
                        {DEVICE_LABEL[v.device]}
                        {v.referrer ? ` · ${v.referrer}` : ''}
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        <strong className="text-ink">{formatDuration(v.activeSec)}</strong> · {v.maxScrollPct}%
                        {v.maxSection && (
                          <p className="max-w-[200px] truncate text-[11px] text-muted">{v.maxSection}</p>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-1">
                          {v.milestones.map((m) => (
                            <span
                              key={m}
                              className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                            >
                              {MILESTONE_LABEL[m] ?? m}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
