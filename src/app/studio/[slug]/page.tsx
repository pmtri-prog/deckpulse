import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

import { ReviewStudio } from '@/components/ReviewStudio';
import { requireAdminPage } from '@/lib/auth';
import { getBrandConfig, resolveOrigin } from '@/lib/env';
import { getAdminReviewContext } from '@/lib/review';
import { slugParamSchema } from '@/lib/schemas';

export const dynamic = 'force-dynamic';

export default async function AdminStudioPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await requireAdminPage();

  const { slug: rawSlug } = await params;
  const parsed = slugParamSchema.safeParse(rawSlug);
  if (!parsed.success) notFound();

  const origin = resolveOrigin(await headers());
  const ctx = await getAdminReviewContext(parsed.data, origin);
  if (!ctx) notFound();

  const brand = getBrandConfig();
  return <ReviewStudio initialContext={ctx} brandName={brand.name} />;
}
