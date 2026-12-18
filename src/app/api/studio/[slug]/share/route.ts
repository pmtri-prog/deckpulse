import { NextResponse } from 'next/server';

import { requireAdminApi } from '@/lib/auth';
import { resolveOrigin } from '@/lib/env';
import { createReviewShareLink } from '@/lib/review';
import { reviewLinkCreateSchema, slugParamSchema } from '@/lib/schemas';

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { slug: rawSlug } = await ctx.params;
  const slugParsed = slugParamSchema.safeParse(rawSlug);
  if (!slugParsed.success) return NextResponse.json({ error: 'Slug không hợp lệ.' }, { status: 400 });

  const parsed = reviewLinkCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Thông tin link review không hợp lệ.' }, { status: 400 });
  }

  const res = await createReviewShareLink(slugParsed.data, parsed.data, resolveOrigin(req.headers));
  return NextResponse.json(res);
}
