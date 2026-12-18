import { headers } from 'next/headers';

import { ReviewStudio } from '@/components/ReviewStudio';
import { getBrandConfig, resolveOrigin } from '@/lib/env';
import { getGuestReviewContext } from '@/lib/review';

export const dynamic = 'force-dynamic';

export default async function GuestReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const origin = resolveOrigin(await headers());
  const ctx = await getGuestReviewContext(token, origin);
  const brand = getBrandConfig();

  if (!ctx) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-canvas p-6">
        <div className="max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-xs">
          <h1 className="text-base font-bold text-ink">Link duyệt tài liệu đã hết hạn hoặc bị thu hồi</h1>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Liên hệ người gửi để nhận đường link review mới.
          </p>
        </div>
      </main>
    );
  }

  return <ReviewStudio initialContext={ctx} brandName={brand.name} guestToken={token} />;
}
