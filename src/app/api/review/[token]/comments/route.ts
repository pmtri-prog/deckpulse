import { NextResponse } from 'next/server';

import { createComment, listCommentsForSlug, verifyGuestReviewToken } from '@/lib/review';
import { guestCommentCreateSchema } from '@/lib/schemas';

export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const link = await verifyGuestReviewToken(token);
  if (!link) return NextResponse.json({ error: 'Link review đã hết hạn hoặc bị thu hồi.' }, { status: 404 });

  const comments = await listCommentsForSlug(link.slug);
  return NextResponse.json({ comments });
}

export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const link = await verifyGuestReviewToken(token);
  if (!link) return NextResponse.json({ error: 'Link review đã hết hạn hoặc bị thu hồi.' }, { status: 404 });

  const parsed = guestCommentCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Nhập tên và nội dung góp ý hợp lệ.' }, { status: 400 });
  }

  try {
    const res = await createComment(link.slug, parsed.data, 'guest');
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Không gửi được góp ý.' }, { status: 400 });
  }
}
