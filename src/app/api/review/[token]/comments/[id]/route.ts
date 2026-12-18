import { NextResponse } from 'next/server';
import { z } from 'zod';

import { resolveComment, verifyGuestReviewToken } from '@/lib/review';
import { guestCommentResolveSchema } from '@/lib/schemas';

const idSchema = z.string().uuid();

export async function PATCH(req: Request, ctx: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await ctx.params;
  const link = await verifyGuestReviewToken(token);
  if (!link) return NextResponse.json({ error: 'Link review đã hết hạn hoặc bị thu hồi.' }, { status: 404 });
  if (!idSchema.safeParse(id).success) return NextResponse.json({ error: 'ID góp ý không hợp lệ.' }, { status: 400 });

  const parsed = guestCommentResolveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });

  const comments = await resolveComment(
    link.slug,
    id,
    parsed.data.resolved,
    parsed.data.actorName || link.label,
    parsed.data.resolutionNote,
  );
  return NextResponse.json({ comments });
}
