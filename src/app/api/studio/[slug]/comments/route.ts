import { NextResponse } from 'next/server';

import { requireAdminApi } from '@/lib/auth';
import { createComment, listCommentsForSlug } from '@/lib/review';
import { commentCreateSchema, slugParamSchema } from '@/lib/schemas';

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { slug: rawSlug } = await ctx.params;
  const slugParsed = slugParamSchema.safeParse(rawSlug);
  if (!slugParsed.success) return NextResponse.json({ error: 'Slug không hợp lệ.' }, { status: 400 });

  const comments = await listCommentsForSlug(slugParsed.data);
  return NextResponse.json({ comments });
}

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const { slug: rawSlug } = await ctx.params;
  const slugParsed = slugParamSchema.safeParse(rawSlug);
  if (!slugParsed.success) return NextResponse.json({ error: 'Slug không hợp lệ.' }, { status: 400 });

  const parsed = commentCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Nội dung góp ý không hợp lệ.' }, { status: 400 });
  }

  try {
    const res = await createComment(slugParsed.data, parsed.data, 'admin');
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Không lưu được góp ý.' }, { status: 400 });
  }
}
