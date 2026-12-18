import { NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAdminApi } from '@/lib/auth';
import { revokeReviewShareLink } from '@/lib/review';
import { slugParamSchema } from '@/lib/schemas';

const idSchema = z.string().uuid();

export async function DELETE(_req: Request, ctx: { params: Promise<{ slug: string; id: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { slug: rawSlug, id } = await ctx.params;
  const slugParsed = slugParamSchema.safeParse(rawSlug);
  if (!slugParsed.success || !idSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Tham số không hợp lệ.' }, { status: 400 });
  }

  const shareLinks = await revokeReviewShareLink(slugParsed.data, id);
  return NextResponse.json({ shareLinks });
}
